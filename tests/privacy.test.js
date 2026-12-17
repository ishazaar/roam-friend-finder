import test from "node:test";
import assert from "node:assert/strict";
import { scryptSync } from "node:crypto";
import { database } from "../lib/database.js";
import { dispatch } from "../api/roam.js";
import { privateClient } from "../app/private.js";
import { action, InputError } from "../lib/service.js";
import { expire, SOS_LIFETIME } from "../lib/privacy.js";
import { keyring } from "../app/keys.js";

function testApp() {
  const db = database(),
    sql = db.raw,
    wire = [];
  function device() {
    let cookie, cached;
    const cache = async (mode, v) => {
      if (mode === "put") cached = structuredClone(v);
      if (mode === "clear") cached = undefined;
      return cached;
    };
    const send = async (x) => {
      wire.push(x);
      const { newCookie, ...r } = await dispatch(x, cookie, (_, fn) => {
        expire(db);
        return fn(db);
      });
      if (newCookie !== undefined) cookie = newCookie;
      return r;
    };
    let app = privateClient(send, cache);
    return {
      send,
      cache,
      call: (op, fields = {}) => app.request({ op, ...fields }),
      reload() {
        app = privateClient(send, cache);
      },
    };
  }
  async function account(user) {
    const d = device(),
      login = { user, password: crypto.randomUUID() };
    const { me } = await d.call("signup", login);
    return { ...d, id: me.id, login };
  }
  async function link(a, b) {
    await a.call("request", { to: b.id });
    await b.call("accept", { to: a.id });
    await a.call("state");
  }
  return { db, sql, wire, device, account, link };
}
const fix = () => ({
  lat: 11.1234567,
  lon: 76.212345,
  acc: 6,
  t: Date.now(),
  speed: 5,
  activity: "Walking",
  battery: 90,
  label: "Private dorm",
});
const contacts = async (app) => {
  const a = await app.account("one"),
    b = await app.account("two");
  await app.link(a, b);
  return { a, b, members: [b.id] };
};
test("pending requests give no key or location, encrypted pins are one-way, expire and stop on ghost mode", async () => {
  const app = testApp(),
    { a, b, members } = await contacts(app),
    c = await app.account("three");
  await a.call("request", { to: c.id });
  await assert.rejects(a.call("accept", { to: c.id }), InputError);
  assert.equal((await c.call("state")).friends[0].pub, null);
  await assert.rejects(c.call("share", { minutes: 15, members: [a.id] }));
  await assert.rejects(a.call("message", { to: c.id, text: "test" }));
  await c.call("accept", { to: a.id });
  await a.call("state");
  const { session, expires } = await a.call("share", { members, minutes: 15 });
  await a.call("state");
  const p = fix();
  await a.call("fix", { session, fix: p });
  const send = app.wire.at(-1);
  assert.deepEqual(Object.keys(send.boxes), members);
  const view = await b.call("state");
  assert.deepEqual(view.friends[0].fix, p);
  assert.equal(
    view.friends[0].code,
    (await a.call("state")).friends.find((f) => f.id === b.id).code,
  );
  assert.equal((await c.call("state")).friends[0].fix, null);
  assert.ok((await a.call("state")).friends.every((v) => v.fix === null));
  const other = await c.cache("get"),
    own = await a.cache("get");
  await assert.rejects(
    keyring(other.secret, other).open(
      own,
      ["pin", a.id, b.id, expires, p.t],
      send.boxes[b.id],
    ),
  );
  const db = app.db;
  const row = () =>
    db.raw
      .prepare("SELECT fix,updated,session FROM people WHERE id=?")
      .get(a.id);
  assert.ok(row().fix);
  assert.ok(!row().fix.includes("11.1234567"));
  const owner = db.raw
    .prepare("select owner from people where id=?")
    .get(b.id).owner;
  assert.equal(
    (await action(db, owner, { op: "state" }, expires + 1)).friends[0].box,
    null,
  );
  expire(db, expires + 1);
  assert.equal(row().fix, null);
  assert.equal(row().session, null);
  const share = await a.call("share", { members, minutes: 15 });
  await a.call("state");
  await a.call("fix", { session: share.session, fix: fix() });
  await a.call("ghost", { value: true });
  assert.equal(row().fix, null);
  await assert.rejects(a.send({ ...send, session: share.session }), InputError);
  assert.equal((await b.call("state")).friends[0].fix, null);
  await a.call("ghost", { value: false });
  assert.deepEqual((await a.call("state")).me.sharing, []);
  db.raw.close();
});
test("private geofences, groups, uncertainty band and irreversible consent removal in both directions", async () => {
  const app = testApp(),
    { a, b, members } = await contacts(app);
  for (const [sender, peer] of [
    [a, b],
    [b, a],
  ]) {
    const targets = [peer.id];
    await sender.call("trusted", { members: targets });
    await sender.call("schedule", { at: Date.now() + 300000 });
    await sender.call("place", {
      ...fix(),
      name: "Secret building",
      members: targets,
      radius: 100,
    });
    await sender.call("group", { name: "Roomies", members: targets });
  }
  const { session } = await a.call("share", { members, minutes: 15 });
  await a.call("state");
  const p = fix();
  for (const [i, delta] of [0.005, 0, 0.00091, 0.005].entries()) {
    await a.call("fix", {
      session,
      fix: { ...p, t: p.t + i * 2000, lat: p.lat + delta },
    });
  }
  const e = (await b.call("state")).events;
  assert.deepEqual(e.map((a) => a.body.text).sort(), [
    "Arrived at Secret building",
    "Left Secret building",
  ]);
  const snapshot = JSON.stringify([
    app.wire,
    app.sql.prepare("SELECT * FROM people").all(),
    app.sql.prepare("SELECT * FROM events").all(),
  ]);
  for (const keyword of [
    "Secret building",
    "Private dorm",
    "11.1234567",
    "Roomies",
    "Arrived at",
  ])
    assert.ok(!snapshot.includes(keyword));
  await b.call("remove", { to: a.id });
  assert.equal(app.sql.prepare("select count(*) n from events").get().n, 0);
  await app.link(a, b);
  for (const person of [a, b]) {
    const { me, events } = await person.call("state");
    assert.deepEqual(me.places[0].members, []);
    assert.deepEqual(me.groups[0].members, []);
    assert.deepEqual(me.trusted, []);
    assert.deepEqual(me.sharing, []);
    assert.equal(me.checkin, null);
    assert.equal(events.length, 0);
  }
  app.sql.close();
});
test("new chat is encrypted in transit to the server and in storage, with second-device access, tamper detection, and logout", async () => {
  const app = testApp(),
    { a, b } = await contacts(app);
  const text = "this is my private message";
  await a.call("message", { to: b.id, text });
  await b.call("ping", { to: a.id });
  const body = app.sql
    .prepare("select body from events where kind='message'")
    .get().body;
  assert.ok(!body.includes(text) && !JSON.stringify(app.wire).includes(text));
  assert.ok(!JSON.stringify(app.wire).includes(a.login.password));
  assert.equal((await a.cache("get")).secret.extractable, false);
  b.reload();
  assert.equal(
    (await b.call("state")).events.find((e) => e.kind === "message").body.text,
    text,
  );
  const d = app.device();
  await assert.rejects(
    d.call("login", { ...a.login, password: crypto.randomUUID() }),
    InputError,
  );
  const logged = await d.call("login", a.login);
  assert.equal(logged.events.find((e) => e.kind === "message").body.text, text);
  const box = JSON.parse(body).box;
  app.sql
    .prepare("UPDATE events SET body=? WHERE kind='message'")
    .run(JSON.stringify({ box: (box[0] === "A" ? "B" : "A") + box.slice(1) }));
  assert.equal(
    (await b.call("state")).events.find((e) => e.kind === "message").body.text,
    "Encrypted message unavailable",
  );
  await a.call("clearChat", { to: b.id });
  assert.deepEqual((await b.call("state")).events, []);
  await a.call("logout");
  assert.equal(await a.cache("get"), undefined);
  assert.ok((await a.call("state")).signin);
  app.sql.close();
});
test("SOS uses confirmed recipients, defaults to no coordinates, expires and can be withdrawn. Check-ins still work", async () => {
  const app = testApp(),
    { a, b, members } = await contacts(app),
    c = await app.account("three");
  await app.link(a, c);
  await a.call("trusted", { members: [c.id] });
  await a.call("schedule", { at: Date.now() + 60000 });
  assert.equal((await c.call("state")).events.length, 0);
  const owner = app.sql
    .prepare("select owner from people where id=?")
    .get(c.id).owner;
  assert.equal(
    (await action(app.db, owner, { op: "state" }, Date.now() + 90000)).events[0]
      .kind,
    "missed",
  );
  await a.call("safe");
  assert.equal((await c.call("state")).events[0].kind, "safe");
  await a.call("ghost", { value: true });
  await a.call("sos", { members });
  assert.ok(!(await b.call("state")).events[0].body.fix);
  const p = fix();
  await a.call("sos", { members, fix: p });
  assert.ok(
    (await b.call("state")).events.some((e) => e.body.fix?.lat === p.lat),
  );
  assert.ok(!(await c.call("state")).events.some((e) => e.kind === "sos"));
  assert.ok(!JSON.stringify(app.wire).includes(String(p.lat)));
  await a.call("revokeSos");
  assert.ok(!(await b.call("state")).events.some((e) => e.body.fix));
  await a.call("sos", { members, fix: p });
  expire(app.db, Date.now() + SOS_LIFETIME + 1);
  assert.ok(!(await b.call("state")).events.some((e) => e.body.fix));
  assert.ok(
    app.sql
      .prepare("select body from events where kind='sos'")
      .all()
      .every((e) => e.body === "{}"),
  );
  app.sql.close();
});
test("permanent deletion verifies credentials, purges all sessions and removes references without deleting the friend's account", async () => {
  const app = testApp(),
    { a, b, members } = await contacts(app);
  const second = app.device();
  await second.call("login", a.login);
  await a.call("share", { members, minutes: 15 });
  await a.call("state");
  await a.call("fix", {
    session: app.sql.prepare("SELECT session FROM people WHERE id=?").get(a.id)
      .session,
    fix: fix(),
  });
  await b.call("trusted", { members: [a.id] });
  await b.call("message", { to: a.id, text: "Goodbye" });
  await assert.rejects(
    a.call("deleteAccount", { password: a.login.password, confirm: "typo" }),
    InputError,
  );
  await assert.rejects(
    a.call("deleteAccount", {
      password: crypto.randomUUID(),
      confirm: "DELETE",
    }),
    InputError,
  );
  const owner = app.sql
    .prepare("select owner from people where id=?")
    .get(a.id).owner;
  assert.ok(
    (
      await a.call("deleteAccount", {
        password: a.login.password,
        confirm: "DELETE",
      })
    ).deleted,
  );
  assert.ok((await second.call("state")).signin);
  const left = await b.call("state");
  assert.equal(left.me.id, b.id);
  for (const table of [
    "users",
    "keysafe",
    "people",
    "sessions",
    "access",
    "links",
    "events",
  ]) {
    const data = JSON.stringify(
      app.sql.prepare("SELECT * FROM " + table).all(),
    );
    assert.ok(!data.includes(a.id) && !data.includes(owner));
  }
  await assert.rejects(a.call("login", a.login));
  app.sql.close();
});
test("legacy password upgrade preserves friend connections, upgrades saved places and old sent chats", async () => {
  const app = testApp(),
    { db, sql } = app;
  const b = await app.account("peer");
  const password = crypto.randomUUID(),
    user = "legacy",
    salt = "test-salt";
  sql
    .prepare("INSERT INTO users VALUES(?,?,?,?)")
    .run(
      "old",
      user,
      salt,
      scryptSync(password, salt, 64, {
        N: 32768,
        r: 8,
        p: 2,
        maxmem: 67108864,
      }).toString("hex"),
    );
  const a = (
    await action(db, "old", { op: "register", name: "First", avatar: 3 })
  ).me;
  const id = crypto.randomUUID();
  sql
    .prepare("UPDATE people SET prefs=? WHERE id=?")
    .run(
      JSON.stringify({
        places: [
          { id, name: "Old home", lat: 10, lon: 15, members: [], radius: 100 },
        ],
      }),
      a.id,
    );
  await action(db, "old", { op: "request", to: b.id });
  await b.call("accept", { to: a.id });
  sql
    .prepare("insert into events values(?,?,?,?,?,?)")
    .run(
      crypto.randomUUID(),
      a.id,
      b.id,
      "message",
      JSON.stringify({ text: "old content" }),
      Date.now(),
    );
  const d = app.device();
  await assert.rejects(
    d.call("login", { user, password: crypto.randomUUID() }),
  );
  const logged = await d.call("login", { user, password });
  assert.equal(logged.me.id, a.id);
  assert.equal(logged.me.places[0].name, "Old home");
  for (
    let n = 0;
    n < 30 &&
    sql.prepare("select body from events").get().body.includes("old content");
    n++
  )
    await new Promise((r) => setTimeout(r, 10));
  assert.ok(
    !sql.prepare("select body from events").get().body.includes("old content"),
  );
  assert.ok(
    !sql
      .prepare("select prefs from people where id=?")
      .get(a.id)
      .prefs.includes("Old home"),
  );
  assert.equal((await b.call("state")).events[0].body.text, "old content");
  assert.equal((await d.call("state")).me.places[0].name, "Old home");
  app.sql.close();
});
