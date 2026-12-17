import test from "node:test";
import assert from "node:assert/strict";
import { database, withStore } from "../lib/database.js";
import { action, InputError } from "../lib/service.js";
import { dispatch as rawDispatch } from "../api/roam.js";
import { credential, enroll } from "../app/keys.js";
async function dispatch(input, cookie, storage) {
  if (["signup", "login"].includes(input.op))
    input = {
      ...input,
      password: await credential(input.user, input.password),
      vault: input.op === "signup" ? await enroll(input.password) : undefined,
    };
  return rawDispatch({ ...input, version: 2 }, cookie, storage);
}
import { smooth, activity, distance } from "../lib/shared.js";
const t = Date.now();
const loc = { lat: 12.4, lon: 76.2, acc: 5, t };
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
  await send({ op: "logout", acting: a.me.id }, a.newCookie);
  const b = await send({ op: "login", ...credentials });
  assert.equal(a.me.id, b.me.id);
  assert.equal(conflicts, 0);
  assert.equal(version, 3);
});
