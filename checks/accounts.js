// Deployment gate. Exercise the real storage provider in a unique temporary
// namespace. No real accounts or live database objects are read or modified.
import * as blob from "@vercel/blob";
import { randomUUID } from "node:crypto";
import { dispatch } from "../api/roam.js";
import { withStore } from "../lib/database.js";
if (!process.env.BLOB_READ_WRITE_TOKEN)
  throw Error("Private storage must be configured.");
const path = "checks/" + randomUUID() + ".sqlite";
const start = Date.now();
const log = (...args) =>
  console.log("Account check", Date.now() - start, "ms", ...args);
let written = false;
const provider = {
  ...blob,
  get: async (_, options) => {
    const r = await blob.get(path, options);
    log("read", r?.statusCode || 404, "version", Boolean(r?.blob?.etag));
    return r;
  },
  head: async (_, options) => blob.head(path, options),
  put: async (_, data, options) => {
    const result = await blob.put(path, data, options);
    written = true;
    log("saved", Boolean(options.ifMatch));
    return result;
  },
};
let cookie;
const account = { user: "test_user", password: randomUUID() };
async function run(op, data = {}) {
  const r = await dispatch({ op, ...data }, cookie, (write, fn) =>
    withStore(write, fn, provider),
  );
  if (r.newCookie !== undefined) cookie = r.newCookie;
  log(op, r.me ? "profile loaded" : r.signin ? "signed out" : "pending");
  return r;
}
try {
  const created = await run("signup", { ...account, name: "Test User" });
  if (!created.me?.id || !cookie) throw Error("Missing profile");
  await run("logout");
  const loggedIn = await run("login", account);
  const restored = await run("state");
  if (loggedIn.me?.id !== created.me.id || restored.me?.id !== created.me.id)
    throw Error("Session not restored");
  log("passed");
} catch (e) {
  log(
    "failed",
    e.stage || "account",
    e.constructor.name,
    String(e.message)
      .replace(/https?:[^ ]+|[A-Za-z0-9_-]{22,}/g, "[redacted]")
      .slice(0, 100),
  );
  process.exitCode = 1;
} finally {
  if (written) await blob.del(path);
}
