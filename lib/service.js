import { unlink, SOS_LIFETIME } from "./privacy.js";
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
const envelope = (v, max = 5000) => {
  check(
    typeof v === "string" &&
      v.length <= max &&
      /^[A-Za-z0-9+/]{16}\.[A-Za-z0-9+/]{22,}={0,2}$/.test(v),
    "Update Roam to send encrypted data.",
  );
  return v;
};
const eventId = (value) => {
  check(typeof value === "string" && /^[a-f0-9-]{36}$/.test(value));
  return value;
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
    db.raw.exec("BEGIN IMMEDIATE");
    try {
      unlink(db, id, target);
      db.raw.exec("COMMIT");
    } catch (e) {
      db.raw.exec("ROLLBACK");
      throw e;
    }
  } else if (op === "clearChat") {
    await friends([target]);
    await q(
      "DELETE FROM events WHERE ((sender=? AND receiver=?) OR (sender=? AND receiver=?)) AND at<=?",
      id,
      target,
      target,
      id,
      now,
    ).run();
  } else if (op === "revokeSos") {
    await q(
      "UPDATE events SET body='{}' WHERE sender=? AND kind='sos'",
      id,
    ).run();
  } else if (op === "migrate") {
    // Only owners can upgrade their own legacy items. Never replace ciphertext.
    check(Array.isArray(x.items) && x.items.length > 0 && x.items.length <= 40);
    const batch = [];
    for (const item of x.items) {
      const box = envelope(item.box);
      if (["places", "groups"].includes(item.key)) {
        const arr = prefs[item.key] || [];
        const i = arr.findIndex((v) => v.id === item.id && !v.box);
        if (i !== -1) {
          arr[i] = { id: item.id, members: arr[i].members, box };
          batch.push(pref(item.key, arr));
        }
      } else {
        batch.push(
          q(
            `UPDATE events SET body=? WHERE sender=? AND id=? AND kind IN ('zone','message')
          AND json_type(body,'$.box') IS NULL`,
            json({ box }),
            id,
            item.id,
          ),
        );
      }
    }
    if (batch.length) await db.batch(batch);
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
        box: envelope(x.box, 1800),
        id: eventId(x.id),
        members: await friends(x.members || []),
      };
      if (op === "group")
        check(item.members.length > 0, "Select friends to create a group.");
      other.unshift(item);
    }
    check(other.length <= 50, "Save up to 50 items.");
    await pref(key, other).run();
  } else if (op === "trusted") {
    await pref("trusted", await friends(x.members)).run();
  } else if (op === "share" || op === "stop" || op === "ghost") {
    const people = op === "share" ? await friends(x.members) : [];
    if (op === "share" && prefs.ghost)
      check(x.leaveGhost === true, "Turn off Ghost mode before sharing.");
    if (op === "share")
      check(
        people.length && [15, 60, 240, 480, 1440, 10080].includes(x.minutes),
        "Select friends and a duration.",
      );
    if (people.length) {
      for (const peer of people)
        check(
          await q(
            "SELECT 1 FROM keysafe k JOIN people p ON k.owner=p.owner WHERE p.id=?",
            peer,
          ).first(),
          "Ask your friend to log in to enable encryption first.",
        );
    }
    const expires = now + x.minutes * 60000;
    const session = people.length ? uuid() : null;
    const batch = [
      q("DELETE FROM access WHERE sender=?", id),
      q(
        "UPDATE people SET fix=NULL,session=?,updated=0 WHERE id=?",
        session,
        id,
      ),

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
    check(
      Number.isSafeInteger(x.t) && Math.abs(now - x.t) < 120000,
      "Waiting for a fresh position.",
    );
    if (x.t <= row.updated) return { ok: true };
    const boxes = {};
    for (const { receiver } of grants)
      boxes[receiver] = envelope(x.boxes?.[receiver], 1600);
    const batch = [];
    check(Array.isArray(x.alerts) && x.alerts.length <= 60);
    for (const entry of x.alerts) {
      const place = (prefs.places || []).find((p) => p.id === entry.place);
      if (!place?.members.includes(entry.to) || !boxes[entry.to]) continue;
      batch.push(
        event(
          entry.to,
          "zone",
          { box: envelope(entry.box, 1200) },
          now,
          eventId(entry.id),
        ),
      );
    }
    batch.push(
      q(
        "UPDATE people SET fix=?,updated=? WHERE id=? AND session=? AND updated<?",
        json(boxes),
        x.t,
        id,
        x.session,
        x.t,
      ),
    );
    const res = await db.batch(batch);
    check(res.at(-1).meta.changes > 0, "Sharing ended on this device.");
    return { ok: true };
  } else if (["message", "ping", "ask"].includes(op)) {
    await friends([target]);
    if (op === "message")
      await event(
        target,
        op,
        { box: envelope(x.box) },
        now,
        eventId(x.id),
      ).run();
    else await event(target, op, {}).run();
  } else if (["sos", "schedule", "safe", "cancel"].includes(op)) {
    const pending = prefs.checkin;
    const targets = await friends(
      op === "sos"
        ? x.members
        : (["safe", "cancel"].includes(op) && pending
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
        batch.push(event(t, "missed", {}, x.at, token + ":" + t));
    } else if (op === "sos") {
      // Send only to the contacts selected in this confirmation, in one write.
      batch.push(pref("trusted", targets));
      for (const t of targets) {
        const entry = x.packets?.[t];
        batch.push(
          event(
            t,
            op,
            x.withPosition ? { box: envelope(entry?.box, 1000) } : {},
            now,
            eventId(entry?.id),
          ),
        );
      }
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
      if (op === "safe") for (const t of targets) batch.push(event(t, op, {}));
    }
    if (batch.length) await db.batch(batch);
  } else if (!["state", "register"].includes(op))
    throw new InputError("Unknown request.");
  if (op !== "state") row = await read();
  const [connections, alerts, grants] = await Promise.all([
    all(
      `SELECT p.id,p.name,p.avatar,l.accepted,l.a, CASE WHEN l.accepted=1 THEN k.pub END AS pub,g.expires AS until, CASE WHEN l.accepted=1 AND g.expires>? THEN p.updated END AS updated, CASE WHEN l.accepted=1 AND g.expires>? THEN p.fix END AS fix FROM links l JOIN people p ON p.id=CASE WHEN l.a=? THEN l.b ELSE l.a END LEFT JOIN keysafe k ON k.owner=p.owner LEFT JOIN access g ON g.sender=p.id AND g.receiver=? WHERE (l.a=? OR l.b=?)`,
      now,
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
  delete current.zones;
  const pub = (await q("SELECT pub FROM keysafe WHERE owner=?", owner).first())
    ?.pub;
  // Page through old outbound chat independently from the latest conversation window.
  const archive = await all(
    `SELECT e.id,e.kind,e.body,e.receiver FROM events e
    JOIN people p ON p.id=e.receiver JOIN keysafe k ON k.owner=p.owner
    WHERE e.sender=? AND e.kind IN ('message','zone') AND json_type(e.body,'$.box') IS NULL LIMIT 10`,
    id,
  );
  return {
    archive: archive
      .filter((e) => ids.has(e.receiver))
      .map((e) => ({ ...e, body: parse(e.body) })),
    me: {
      pub,
      handle: (await q("SELECT handle FROM users WHERE uid=?", owner).first())
        ?.handle,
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
      pub: v.pub,
      box: parse(v.fix)?.[id] || null,
      updated: v.updated,
      until: v.until,
    })),
    events: alerts
      .filter((a) => ids.has(a.receiver === id ? a.sender : a.receiver))
      .map((a) => {
        if (a.kind !== "sos") return { ...a, body: parse(a.body) };
        const until = a.at + SOS_LIFETIME;
        const body = parse(a.body);
        return {
          ...a,
          until,
          body: until > now && body.box ? { box: body.box } : {},
        };
      }),
    now,
  };
}
