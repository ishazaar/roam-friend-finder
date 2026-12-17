import { credential, enroll, unlock, keyring, fingerprint } from "./keys.js";
import { distance } from "../lib/shared.js";
const uuid = () => crypto.randomUUID();
const system = {
  ping: "Sent you a ping 👋",
  ask: "Can you share your location?",
  missed: "Missed a scheduled safety check-in. Please reach out.",
  safe: "I’m safe.",
  sos: "SOS! I need help. Please contact me now.",
};
const purpose = (kind, id, from, to) => [kind, id, from, to];
const pin = (from, to, expires, t) => ["pin", from, to, expires, t];
const position = (v) =>
  v &&
  Number.isFinite(v.lat) &&
  Number.isFinite(v.lon) &&
  Math.abs(v.lat) <= 90 &&
  Math.abs(v.lon) <= 180;
const publicFix = ({ lat, lon, acc, t, activity, speed, battery, label }) => ({
  lat,
  lon,
  acc,
  t,
  activity,
  speed,
  battery,
  label,
});
function saved(key, v) {
  const name = String(v.name || "").trim();
  if (!name || name.length > 40)
    throw Error("Choose a name up to 40 characters.");
  if (key === "groups") return { name };
  if (!position(v)) throw Error("Choose a valid position.");
  return {
    name,
    lat: v.lat,
    lon: v.lon,
    radius: [50, 100, 200, 500].includes(v.radius) ? v.radius : 100,
  };
}
// IndexedDB stores one non-exportable CryptoKey. The password is never cached.
// When persistence is blocked the open tab works until a reload.
async function deviceKey(mode, value) {
  if (typeof indexedDB === "undefined") return;
  return new Promise((resolve) => {
    const open = indexedDB.open("roam-keys", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("device");
    open.onerror = open.onblocked = () => resolve();
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction(
          "device",
          mode === "get" ? "readonly" : "readwrite",
        );
        const s = tx.objectStore("device");
        const req =
          mode === "put"
            ? s.put(value, "current")
            : mode === "get"
              ? s.get("current")
              : s.clear();
        tx.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        tx.onabort = tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    };
  }).catch(() => undefined);
}
export function privateClient(transport, cache = deviceKey) {
  let identity,
    ring,
    current,
    busyMigration = false,
    zoneKey,
    zones = {};
  const send = (data) => transport({ ...data, version: 2 });
  const contact = (id) =>
    current?.friends?.find((v) => v.id === id && v.status === "friend");
  const requireKeys = (id) => {
    const peer = contact(id);
    if (!peer?.pub)
      throw Error(
        "Ask your friend to log in again to enable encrypted sharing.",
      );
    return peer;
  };
  async function clear() {
    identity = ring = current = zoneKey = null;
    zones = {};
    await cache("clear");
  }
  async function auth(x) {
    const { user, password, op, name } = x;
    const data = { user, op, name, password: await credential(user, password) };
    if (op === "signup") data.vault = await enroll(password);
    let r = await send(data);
    if (r.upgrade) {
      // Only pre-v2 accounts use the previous verifier, once over HTTPS.
      r = await send({
        ...data,
        previous: password,
        vault: data.vault || (await enroll(password)),
      });
    }
    if (!r.me?.pub || r.me.pub !== r.vault?.pub)
      throw Error("Could not verify the encryption key.");
    const secret = await unlock(r.vault, password);
    delete r.vault;
    identity = { id: r.me.id, pub: r.me.pub, secret };
    ring = keyring(secret, identity);
    await cache("put", identity);
    return decode(r);
  }
  async function migrate(data, keys, me, peers) {
    if (busyMigration) return;
    busyMigration = true;
    try {
      const items = [];
      for (const key of ["places", "groups"]) {
        for (const v of data.me[key] || []) {
          if (v.box || items.length >= 20) continue;
          items.push({
            key,
            id: v.id,
            box: await keys.seal(me, [key, v.id, me.id], saved(key, v)),
          });
        }
      }
      for (const e of data.archive || []) {
        const target = peers.get(e.receiver);
        if (!target?.pub || !e.body.text) continue;
        if (items.reduce((n, v) => n + v.box.length, 0) > 38000) break;
        items.push({
          id: e.id,
          box: await keys.seal(
            target,
            purpose(e.kind, e.id, me.id, e.receiver),
            { text: e.body.text },
          ),
        });
      }
      if (items.length && identity === me)
        await send({ op: "migrate", acting: me.id, items });
    } finally {
      busyMigration = false;
    }
  }
  async function decode(data) {
    if (data.signin) {
      await clear();
      return data;
    }
    if (!data.me) return data;
    const { me } = data;
    if (!identity) identity = await cache("get");
    if (!identity || identity.id !== me.id || identity.pub !== me.pub) {
      ring = identity = current = null;
      return { signin: true, local: true, locked: true };
    }
    ring ||= keyring(identity.secret, identity);
    const keys = ring,
      own = identity;
    const peers = new Map(
      data.friends.filter((f) => f.status === "friend").map((f) => [f.id, f]),
    );
    const legacy = !!(
      data.archive?.length || [...me.places, ...me.groups].some((p) => !p.box)
    );
    if (legacy) migrate(data, keys, own, peers).catch(() => {});
    const friends = await Promise.all(
      data.friends.map(async (f) => {
        let fix = null,
          code;
        if (f.pub) {
          code = await fingerprint(me.pub, f.pub);
          if (f.box && f.until > data.now)
            try {
              const p = await keys.open(
                f,
                pin(f.id, me.id, f.until, f.updated),
                f.box,
              );
              if (position(p) && p.t === f.updated && p.acc > 0)
                fix = publicFix(p);
            } catch {}
        }
        return { ...f, fix, code };
      }),
    );
    const decoded = { ...me };
    for (const key of ["places", "groups"]) {
      const list = await Promise.all(
        me[key].map(async (v) => {
          try {
            const entry = v.box
              ? await keys.open(own, [key, v.id, me.id], v.box)
              : v;
            return { ...saved(key, entry), members: v.members, id: v.id };
          } catch {
            return null;
          }
        }),
      );
      decoded[key] = list.filter(Boolean);
    }
    const events = await Promise.all(
      data.events.map(async (e) => {
        const peer = peers.get(e.sender === me.id ? e.receiver : e.sender);
        const body = {
          text: system[e.kind] || "Encrypted message unavailable",
        };
        if (e.body.box)
          try {
            const v = await keys.open(
              peer,
              purpose(e.kind, e.id, e.sender, e.receiver),
              e.body.box,
            );
            if (e.kind === "sos") {
              if (e.until > data.now && position(v))
                body.fix = { ...v, expires: e.until, eventId: e.id };
            } else if (typeof v.text === "string") body.text = v.text;
          } catch {}
        else if (
          ["message", "zone"].includes(e.kind) &&
          typeof e.body.text === "string"
        ) {
          body.text = e.body.text;
          body.legacy = true;
        }
        return { ...e, body };
      }),
    );
    if (identity !== own) throw Error("Your session changed. Sign in again.");
    current = { ...data, me: decoded, friends, events, archive: undefined };
    return current;
  }
  async function encode(x) {
    const { op } = x;
    const { me } = current;
    if (op === "deleteAccount")
      return {
        op,
        confirm: x.confirm,
        password: await credential(me.handle, x.password),
      };
    if (op === "place" || op === "group") {
      if (x.remove) return { op, id: x.id, remove: true };
      const key = op + "s",
        id = x.id || uuid();
      return {
        op,
        id,
        members: x.members,
        box: await ring.seal(me, [key, id, me.id], saved(key, x)),
      };
    }
    if (op === "message") {
      const text = x.text?.trim();
      if (!text || text.length > 600)
        throw Error("Enter a message up to 600 characters.");
      const id = uuid(),
        to = x.to;
      return {
        op,
        id,
        to,
        box: await ring.seal(requireKeys(to), purpose(op, id, me.id, to), {
          text,
        }),
      };
    }
    if (op === "share") {
      for (const id of x.members) requireKeys(id);
      return {
        op,
        minutes: x.minutes,
        members: x.members,
        leaveGhost: x.leaveGhost === true,
      };
    }
    if (op === "sos") {
      if (
        x.fix &&
        (!position(x.fix) ||
          !Number.isFinite(x.fix.t) ||
          Math.abs(Date.now() - x.fix.t) > 90000)
      )
        throw Error("Get a fresh location or send the alert without a pin.");
      const packets = {};
      for (const to of x.members) {
        const id = uuid();
        packets[to] = { id };
        if (x.fix) {
          const { lat, lon, acc, t } = x.fix;
          packets[to].box = await ring.seal(
            requireKeys(to),
            purpose(op, id, me.id, to),
            { lat, lon, acc, t },
          );
        }
      }
      return { op, packets, members: x.members, withPosition: !!x.fix };
    }
    if (op === "fix") {
      if (me.ghost || !me.sharing.length)
        throw Error("Sharing ended on this device.");
      const boxes = {},
        alerts = [],
        t = x.fix.t;
      for (const to of me.sharing)
        boxes[to] = await ring.seal(
          requireKeys(to),
          pin(me.id, to, me.expires, t),
          publicFix(x.fix),
        );
      // Do geofencing locally. No place name or GPS data goes to the server.
      if (zoneKey !== x.session) {
        zones = {};
        zoneKey = x.session;
      }
      const next = { ...zones };
      for (const p of me.places) {
        const d = distance(p, x.fix);
        if (d + x.fix.acc > p.radius && d - x.fix.acc < p.radius) continue;
        const inside = d < p.radius;
        if (typeof zones[p.id] === "boolean" && inside !== zones[p.id]) {
          for (const to of p.members.filter((i) => boxes[i])) {
            const id = uuid();
            if (alerts.length >= 60) break;
            alerts.push({
              id,
              to,
              place: p.id,
              box: await ring.seal(
                requireKeys(to),
                purpose("zone", id, me.id, to),
                { text: (inside ? "Arrived at " : "Left ") + p.name },
              ),
            });
          }
        }
        next[p.id] = inside;
      }
      return { op, boxes, t, alerts, session: x.session, next };
    }
    return x;
  }
  async function request(x) {
    if (["login", "signup"].includes(x.op)) return auth(x);
    if (x.op === "state") return decode(await send({ op: "state" }));
    if (!current) throw Error("Please log in again.");
    const acting = current.me.id;
    const { next, ...payload } = await encode(x);
    const data = await send({ ...payload, acting });
    if (data.ok && next && zoneKey === x.session) zones = next;
    return decode(data);
  }
  return { request, clear };
}
