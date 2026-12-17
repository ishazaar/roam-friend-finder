import test from "node:test";
import assert from "node:assert/strict";
import { database, withStore } from "../lib/database.js";
import { action, InputError } from "../lib/service.js";
import { dispatch } from "../api/roam.js";
import { smooth, activity, distance } from "../lib/shared.js";
const t = Date.now();
async function setup() {
  const db = database(),
    call = (owner, op, params = {}, ms = 0) =>
      action(db, owner, { op, ...params }, t + ms);
  const a = (await call("one", "register", { name: "First", avatar: 1 })).me.id;
  const b = (await call("two", "register", { name: "Second", avatar: 2 })).me
    .id;
  const c = (await call("three", "register", { name: "Third", avatar: 3 })).me
    .id;
  await call("one", "request", { to: b });
  return { db, a, b, c, call };
}
const loc = { lat: 12.4, lon: 76.2, acc: 5, speed: 4.5, battery: 75, t };
test("a pending request grants no location or chat access", async () => {
  const { db, a, b, call } = await setup();
  assert.equal((await call("two", "state")).friends[0].status, "received");
  await assert.rejects(call("one", "accept", { to: b }), InputError);
  await assert.rejects(
    call("two", "share", { members: [a], minutes: 15 }),
    InputError,
  );
  await assert.rejects(
    call("one", "message", { to: b, text: "test" }),
    InputError,
  );
  db.raw.close();
});
test("selected friends can view one way only until expiry or ghost mode", async () => {
  const { db, a, b, c, call } = await setup();
  await call("two", "accept", { to: a });
  await call("one", "request", { to: c });
  await call("three", "accept", { to: a });
  const { session } = await call("one", "share", { members: [b], minutes: 15 });
  await call("one", "fix", { session, fix: loc });
  assert.equal((await call("two", "state")).friends[0].fix.lat, loc.lat);
  assert.equal((await call("two", "state")).friends[0].fix.activity, "Walking");
  assert.equal((await call("one", "state")).friends[0].fix, null);
  assert.equal((await call("three", "state")).friends[0].fix, null);
  assert.equal((await call("two", "state", {}, 900001)).friends[0].fix, null);
  await call("one", "ghost", { value: true });
  await assert.rejects(call("one", "fix", { session, fix: loc }), InputError);
  assert.equal((await call("two", "state")).friends[0].fix, null);
  db.raw.close();
});
test("arrival and departure events with a GPS uncertainty band, private groups and removal", async () => {
  const { db, a, b, call } = await setup();
  await call("two", "accept", { to: a });
  await call("one", "place", {
    ...loc,
    name: "Hostel",
    radius: 100,
    members: [b],
  });
  await call("one", "group", { name: "Friends", members: [b] });
  const { session } = await call("one", "share", { members: [b], minutes: 60 });
  let i = 0;
  for (const lat of [12.41, 12.4, 12.40091, 12.41]) {
    i += 5000;
    await call("one", "fix", { session, fix: { ...loc, lat, t: t + i } }, i);
  }
  const s = await call("two", "state", {}, i);
  assert.deepEqual(
    s.events.map((e) => e.body.text),
    ["Left Hostel", "Arrived at Hostel"],
  );
  assert.equal(s.me.groups.length, 0);
  await call("two", "remove", { to: a });
  assert.equal((await call("one", "state")).friends.length, 0);
  await assert.rejects(call("one", "fix", { session, fix: loc }), InputError);
  db.raw.close();
});
test("check-ins are scheduled server-side, cancelled by safety confirmations and SOS is targeted", async () => {
  const { db, a, b, c, call } = await setup();
  await call("two", "accept", { to: a });
  await call("one", "trusted", { members: [b] });
  await call("one", "schedule", { at: t + 60000 });
  assert.equal((await call("two", "state")).events.length, 0);
  await call("one", "safe", {}, 5000);
  assert.equal((await call("two", "state", {}, 65000)).events[0].kind, "safe");
  await call("one", "schedule", { at: t + 120000 }, 70000);
  assert.equal(
    (await call("two", "state", {}, 120001)).events[0].kind,
    "missed",
  );
  await call("one", "sos", { fix: loc }, 130000);
  assert.equal(
    (await call("two", "state", {}, 135000)).events[0].body.fix.acc,
    5,
  );
  assert.equal((await call("three", "state", {}, 135000)).events.length, 0);
  await assert.rejects(call("one", "trusted", { members: [c] }), InputError);
  db.raw.close();
});
test("session cookies, login failure, correct login, profile, chat, ping and logout", async () => {
  const db = database(),
    send = (op, cookie, args = {}) =>
      dispatch({ op, ...args }, cookie, (_, fn) => fn(db));
  const creds = { user: "test_one", password: crypto.randomUUID() };
  const first = (await send("signup", null, creds)).newCookie;
  const a = (await send("register", first, { name: "A", avatar: "2" })).me.id;
  await send("logout", first);
  assert.ok((await send("state", first)).signin);
  await assert.rejects(
    send("login", null, { ...creds, password: "badpassword1" }),
    InputError,
  );
  const key = (await send("login", null, creds)).newCookie;
  const key2 = (await send("signup", null, { ...creds, user: "test_two" }))
    .newCookie;
  const b = (await send("register", key2, { name: "B", avatar: 3 })).me.id;
  await send("request", key2, { to: a });
  await send("accept", key, { to: b });
  await send("message", key, { to: b, text: "Hello" });
  await send("ping", key2, { to: a });
  assert.deepEqual(
    (await send("state", key)).events.map((e) => e.kind).sort(),
    ["message", "ping"],
  );
  db.raw.close();
});
test("snapshot storage resolves simultaneous edits without overwriting one another", async () => {
  let version = 0,
    bytes;
  class Conflict extends Error {}
  const memory = {
    BlobPreconditionFailedError: Conflict,
    get: async () =>
      bytes
        ? { statusCode: 200, blob: { etag: String(version) }, stream: bytes }
        : null,
    put: async (_, data, o) => {
      if (
        (bytes && o.allowOverwrite === false) ||
        (bytes && o.ifMatch !== String(version))
      )
        throw new Conflict();
      bytes = data;
      version++;
    },
  };
  const signup = (owner) =>
    withStore(
      true,
      (db) => action(db, owner, { op: "register", name: owner, avatar: "1" }),
      memory,
    );
  await Promise.all([signup("one"), signup("two")]);
  assert.equal(
    await withStore(
      false,
      (db) => db.raw.prepare("SELECT COUNT(*) n FROM people").get().n,
      memory,
    ),
    2,
  );
});
test("movement, units and jitter suppression", () => {
  assert.ok(
    Math.abs(distance({ lat: 0, lon: 0 }, { lat: 0, lon: 1 }) - 111195) < 2,
  );
  assert.deepEqual(
    [0, 5, 10, 20, 50].map((x) => activity(x)),
    ["Stationary", "Walking", "Running", "Cycling", "In a vehicle"],
  );
  assert.equal(
    smooth({ ...loc, lat: 12.40001, t: t + 5000, speed: null }, loc).lat,
    loc.lat,
  );
  assert.equal(smooth({ ...loc, speed: null }, null).activity, "Unknown");
});

test("signup creates profile and session in one write, and a lost response is recoverable", async () => {
  const db = database();
  let writes = 0;
  const send = (input, cookie) =>
    dispatch(input, cookie, (write, fn) => {
      if (write) writes++;
      return fn(db);
    });
  const creds = {
    op: "signup",
    user: "  New_Person ",
    password: crypto.randomUUID(),
    name: "Maya",
  };
  const original = await send(creds);
  assert.equal(writes, 1);
  assert.equal(original.me.name, "Maya");
  assert.ok(original.created);
  assert.ok(original.newCookie);
  const retried = await send({
    ...creds,
    user: "new_person",
    name: "Should not replace",
  });
  assert.equal(retried.me.id, original.me.id);
  assert.equal(retried.me.name, "Maya");
  assert.equal(retried.created, false);
  assert.notEqual(original.newCookie, retried.newCookie);
  assert.equal(
    (await send({ op: "state" }, retried.newCookie)).me.id,
    original.me.id,
  );
  await assert.rejects(
    send({ ...creds, password: crypto.randomUUID() }),
    InputError,
  );
  assert.equal(db.raw.prepare("select count(*) n from users").get().n, 1);
  assert.equal(db.raw.prepare("select count(*) n from people").get().n, 1);
  assert.equal(db.raw.prepare("select count(*) n from sessions").get().n, 2);
  db.raw.close();
});
test("old credential-only accounts recover their profile at login", async () => {
  const db = database(),
    send = (input) => dispatch(input, null, (_, fn) => fn(db));
  const creds = { user: "old_user", password: crypto.randomUUID() };
  await send({ ...creds, op: "signup" });
  db.raw.exec("DELETE FROM people");
  const old = await send({ ...creds, op: "login" });
  assert.equal(old.me.name, creds.user);
  assert.equal(old.created, false);
  assert.equal(db.raw.prepare("select count(*) n from users").get().n, 1);
  db.raw.close();
});
test("invalid signup profile rolls back the entire registration", async () => {
  const db = database();
  await assert.rejects(
    dispatch(
      {
        op: "signup",
        user: "person1",
        password: crypto.randomUUID(),
        name: "X".repeat(31),
      },
      null,
      (_, fn) => fn(db),
    ),
    InputError,
  );
  assert.equal(db.raw.prepare("select count(*) n from users").get().n, 0);
  assert.equal(db.raw.prepare("select count(*) n from sessions").get().n, 0);
  db.raw.close();
});

test("conditional writes use the origin ETag, not the download response", async () => {
  let bytes,
    version = 0,
    conflicts = 0;
  class NotFound extends Error {}
  class Conflict extends Error {}
  const origin = {
    BlobNotFoundError: NotFound,
    BlobPreconditionFailedError: Conflict,
    head: async () => {
      if (!bytes) throw new NotFound();
      return { etag: "origin-" + version };
    },
    get: async () =>
      bytes
        ? {
            statusCode: 200,
            stream: bytes,
            blob: { etag: "download-" + version },
          }
        : null,
    put: async (_, next, options) => {
      if (bytes && options.ifMatch !== "origin-" + version) {
        conflicts++;
        throw new Conflict();
      }
      bytes = next;
      version++;
    },
  };
  const send = (input, cookie) =>
    dispatch(input, cookie, (w, fn) => withStore(w, fn, origin));
  const credentials = { user: "qa_user", password: crypto.randomUUID() };
  const a = await send({ op: "signup", ...credentials });
  await send({ op: "logout" }, a.newCookie);
  const b = await send({ op: "login", ...credentials });
  assert.equal(a.me.id, b.me.id);
  assert.equal(conflicts, 0);
  assert.equal(version, 3);
});
