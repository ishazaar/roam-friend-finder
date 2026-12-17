import { distance, activity } from "./shared.js";
const parse = (x) => (x ? JSON.parse(x) : null),
  json = JSON.stringify;
export class InputError extends Error {}
const check = (x, m = "Please check your entry.") => {
  if (!x) throw new InputError(m);
};
const clean = (x, n = 40) => {
  check(typeof x === "string" && x.trim().length > 0 && x.trim().length <= n);
  return x.trim();
};
const point = (p) => {
  check(
    p &&
      Number.isFinite(p.lat) &&
      Math.abs(p.lat) <= 90 &&
      Number.isFinite(p.lon) &&
      Math.abs(p.lon) <= 180,
    "Waiting for a valid device location.",
  );
  return { lat: p.lat, lon: p.lon };
};
const photo = (v) => {
  check(
    /^[0-8]$/.test(v) ||
      /^data:image\/jpeg;base64,[a-zA-Z0-9+/=]{5,36000}$/.test(v),
    "Choose an avatar or a smaller picture.",
  );
  return String(v);
};
const uuid = () => crypto.randomUUID();
const linkId = (a, b) => [a, b].sort().join(":");
export async function action(db, owner, x, now = Date.now()) {
  const q = (sql, ...v) => db.prepare(sql).bind(...v);
  const all = async (...args) => (await q(...args).all()).results;
  const read = () => q("SELECT * FROM people WHERE owner=?", owner).first();
  let row = await read(),
    op = x.op;
  if (op === "register") {
    const id = uuid().replace(/-/g, "").slice(0, 10).toUpperCase();
    await q(
      "INSERT OR IGNORE INTO people(id,owner,name,avatar) VALUES(?,?,?,?)",
      id,
      owner,
      clean(x.name, 30),
      photo(x.avatar),
    ).run();
    row = await read();
  }
  if (!row) {
    check(op === "state", "Create your profile first.");
    return { me: null };
  }
  const { id } = row,
    prefs = parse(row.prefs);
  const target = String(x.to || "")
    .trim()
    .toUpperCase();
  const later = now + 86400000;
  const event = (to, k, b, at = now, uid = uuid()) =>
    q(
      "INSERT OR IGNORE INTO events VALUES(?,?,?,?,?,?)",
      uid,
      id,
      to,
      k,
      json(b),
      at,
    );
  const pref = (k, v) =>
    q(
      "UPDATE people SET prefs=json_set(prefs,?,json(?)) WHERE id=?",
      "$." + k,
      json(v),
      id,
    );
  const link = async (to) =>
    q("SELECT * FROM links WHERE id=?", linkId(id, to)).first();
  const friends = async (list) => {
    check(Array.isArray(list) && list.length <= 30, "Select up to 30 friends.");
    const ok = new Set(
      (
        await all(
          "SELECT a,b FROM links WHERE (a=? OR b=?) AND accepted=1",
          id,
          id,
        )
      ).map((l) => (l.a === id ? l.b : l.a)),
    );
    check(
      list.every((i) => ok.has(i)),
      "Select an accepted friend.",
    );
    return [...new Set(list)];
  };
  if (op === "lookup" || op === "request") {
    const person = await q(
      "SELECT id,name,avatar FROM people WHERE id=?",
      target,
    ).first();
    check(
      person && target !== id,
      "No other profile found. Check the 10-character friend ID.",
    );
    const prev = await link(target);
    if (op === "lookup")
      return {
        ...person,
        status: prev
          ? prev.accepted
            ? "Friends"
            : prev.a === id
              ? "Request sent"
              : "Request received"
          : null,
      };
    check(!prev, "Request already exists.");
    await q(
      "INSERT OR IGNORE INTO links(id,a,b) VALUES(?,?,?)",
      linkId(id, target),
      id,
      target,
    ).run();
  } else if (op === "accept") {
    check((await link(target))?.b === id, "Request unavailable.");
    await q("UPDATE links SET accepted=1 WHERE b=? AND a=?", id, target).run();
  } else if (op === "remove") {
    check(await link(target), "Friend not found.");
    await db.batch([
      q("DELETE FROM links WHERE id=?", linkId(id, target)),
      ...["access", "events"].map((table) =>
        q(
          "DELETE FROM " +
            table +
            " WHERE (sender=? AND receiver=?) OR (sender=? AND receiver=?)",
          id,
          target,
          target,
          id,
        ),
      ),
    ]);
  } else if (op === "profile") {
    await q(
      "UPDATE people SET name=?,avatar=? WHERE id=?",
      clean(x.name, 30),
      photo(x.avatar),
      id,
    ).run();
  } else if (op === "group" || op === "place") {
    const key = op === "group" ? "groups" : "places",
      arr = prefs[key] || [];
    const other = arr.filter((p) => p.id !== x.id);
    if (!x.remove) {
      const item = {
        name: clean(x.name),
        id: arr.find((p) => p.id === x.id)?.id || uuid(),
        members: await friends(x.members || []),
      };
      if (op === "place")
        Object.assign(item, point(x), {
          radius: [50, 100, 200, 500].includes(x.radius) ? x.radius : 100,
        });
      else check(item.members.length > 0, "Select friends to create a group.");
      other.unshift(item);
    }
    check(other.length <= 50, "Save up to 50 items.");
    await pref(key, other).run();
  } else if (op === "trusted") {
    await pref("trusted", await friends(x.members)).run();
  } else if (op === "share" || op === "stop" || op === "ghost") {
    const people = op === "share" ? await friends(x.members) : [];
    if (op === "share")
      check(
        people.length && [15, 60, 240, 480, 1440, 10080].includes(x.minutes),
        "Select friends and a duration.",
      );
    const expires = now + x.minutes * 60000;
    const session = people.length ? uuid() : null;
    const batch = [
      q("DELETE FROM access WHERE sender=?", id),
      q(
        "UPDATE people SET fix=NULL,session=?,updated=0 WHERE id=?",
        session,
        id,
      ),
      pref("zones", {}),
      pref(
        "ghost",
        op === "ghost" ? !!x.value : op === "share" ? false : !!prefs.ghost,
      ),
    ];
    for (const i of people)
      batch.push(
        q("INSERT INTO access VALUES(?,?,?,?)", id + ":" + i, id, i, expires),
      );
    await db.batch(batch);
    if (session) return { session, expires };
  } else if (op === "fix") {
    check(
      row.session && x.session === row.session && !prefs.ghost,
      "Sharing ended on this device.",
    );
    const grants = await all(
      "SELECT receiver FROM access WHERE sender=? AND expires>?",
      id,
      now,
    );
    check(grants.length, "Sharing has expired.");
    const p = x.fix,
      f = point(p);
    check(
      Number.isFinite(p.acc) &&
        p.acc > 0 &&
        p.acc < 5000000 &&
        Math.abs(now - p.t) < 120000,
      "Waiting for a fresh position.",
    );
    f.t = Math.min(now, Math.round(p.t));
    f.acc = p.acc;
    if (f.t <= row.updated) return { ok: true };
    f.speed =
      Number.isFinite(p.speed) && p.speed >= 0 && p.speed <= 600
        ? p.speed
        : null;
    f.activity = activity(f.speed, p.activity === "Running");
    f.battery =
      Number.isFinite(p.battery) && p.battery >= 0 && p.battery <= 100
        ? Math.round(p.battery)
        : null;
    f.label = String(p.label || "").slice(0, 100);
    const zones = prefs.zones || {},
      batch = [];
    for (const place of prefs.places || []) {
      const d = distance(place, f),
        was = zones[place.id];
      if (d + f.acc > place.radius && d - f.acc < place.radius) continue;
      const inside = d < place.radius;
      if (typeof was === "boolean" && inside !== was) {
        for (const t of place.members.filter((i) =>
          grants.some((g) => g.receiver === i),
        )) {
          batch.push(
            q(
              `INSERT OR IGNORE INTO events SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM people WHERE id=? AND session=? AND updated<?)`,
              place.id + ":" + t + ":" + f.t,
              id,
              t,
              "zone",
              json({ text: (inside ? "Arrived at " : "Left ") + place.name }),
              now,
              id,
              x.session,
              f.t,
            ),
          );
        }
      }
      zones[place.id] = inside;
    }
    batch.push(
      q(
        "UPDATE people SET fix=?,updated=?,prefs=json_set(prefs,'$.zones',json(?)) WHERE id=? AND session=? AND updated<?",
        json(f),
        f.t,
        json(zones),
        id,
        x.session,
        f.t,
      ),
    );
    const res = await db.batch(batch);
    check(
      res.at(-1).meta.changes > 0,
      "Position already updated or sharing stopped.",
    );
    return { ok: true };
  } else if (["message", "ping", "ask"].includes(op)) {
    await friends([target]);
    await event(target, op, {
      text:
        op === "message"
          ? clean(x.text, 600)
          : op === "ask"
            ? "Can you share your location?"
            : "Sent you a ping 👋",
    }).run();
  } else if (["sos", "schedule", "safe", "cancel"].includes(op)) {
    const pending = prefs.checkin;
    const targets = await friends(
      (["safe", "cancel"].includes(op) && pending
        ? pending.members
        : prefs.trusted) || [],
    );
    check(targets.length || op === "cancel", "Choose trusted contacts first.");
    const batch = [];
    if (op === "schedule") {
      check(!pending, "Finish your current check-in first.");
      check(
        Number.isSafeInteger(x.at) &&
          x.at > now &&
          x.at <= later * 1 + 6 * 86400000,
        "Choose a future time within seven days.",
      );
      const token = uuid();
      batch.push(pref("checkin", { at: x.at, token, members: targets }));
      for (const t of targets)
        batch.push(
          event(
            t,
            "missed",
            { text: "Missed a scheduled safety check-in. Please reach out." },
            x.at,
            token + ":" + t,
          ),
        );
    } else if (op === "sos") {
      const pos = x.fix
        ? { ...point(x.fix), acc: Number(x.fix.acc), t: Number(x.fix.t) }
        : null;
      for (const t of targets)
        batch.push(
          event(t, op, {
            text: "SOS! I need help. Please contact me now.",
            fix: pos,
          }),
        );
    } else {
      if (pending) {
        batch.push(pref("checkin", null));
        for (const t of targets)
          batch.push(
            q(
              "DELETE FROM events WHERE id=? AND at>?",
              pending.token + ":" + t,
              now,
            ),
          );
      }
      if (op === "safe")
        for (const t of targets)
          batch.push(event(t, op, { text: "I’m safe." }));
    }
    if (batch.length) await db.batch(batch);
  } else if (!["state", "register"].includes(op))
    throw new InputError("Unknown request.");
  if (op !== "state") row = await read();
  const [connections, alerts, grants] = await Promise.all([
    all(
      `SELECT p.id,p.name,p.avatar,l.accepted,l.a, g.expires AS until, CASE WHEN l.accepted=1 AND g.expires>? THEN p.fix END AS fix FROM links l JOIN people p ON p.id=CASE WHEN l.a=? THEN l.b ELSE l.a END LEFT JOIN access g ON g.sender=p.id AND g.receiver=? WHERE (l.a=? OR l.b=?)`,
      now,
      id,
      id,
      id,
      id,
    ),
    all(
      "SELECT * FROM events WHERE (receiver=? OR sender=?) AND at<=? ORDER BY at DESC LIMIT 150",
      id,
      id,
      now,
    ),
    all(
      "SELECT receiver,expires FROM access WHERE sender=? AND expires>?",
      id,
      now,
    ),
  ]);
  const current = parse(row.prefs),
    ids = new Set(connections.filter((c) => c.accepted).map((c) => c.id));
  for (const key of ["groups", "places"])
    current[key] = (current[key] || []).map((v) => ({
      ...v,
      members: v.members.filter((i) => ids.has(i)),
    }));
  current.trusted = (current.trusted || []).filter((i) => ids.has(i));
  return {
    me: {
      id,
      name: row.name,
      avatar: row.avatar,
      ...current,
      sharing: grants.map((g) => g.receiver),
      expires: grants[0]?.expires || 0,
    },
    friends: connections.map((v) => ({
      id: v.id,
      name: v.name,
      avatar: v.avatar,
      status: v.accepted ? "friend" : v.a === id ? "sent" : "received",
      fix: parse(v.fix),
      until: v.until,
    })),
    events: alerts
      .filter((a) => ids.has(a.receiver === id ? a.sender : a.receiver))
      .map((a) => ({ ...a, body: parse(a.body) })),
    now,
  };
}
