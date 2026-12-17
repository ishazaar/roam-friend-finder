import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { action, InputError } from "../lib/service.js";
import { removeAccount } from "../lib/privacy.js";
import { withStore } from "../lib/database.js";
const derive = promisify(scrypt),
  hash = (x) => createHash("sha256").update(x).digest("hex");
const token = () => randomBytes(32).toString("hex"),
  ttl = 30 * 86400;
const attempts = new Map();
function validateVault(v) {
  if (
    !v ||
    typeof v.pub !== "string" ||
    typeof v.salt !== "string" ||
    typeof v.box !== "string" ||
    !/^[A-Za-z0-9+/]{87}=$/.test(v.pub) ||
    !/^[A-Za-z0-9+/]{32}$/.test(v.salt) ||
    !/^[A-Za-z0-9+/]{16}\.[A-Za-z0-9+/]{120,340}={0,2}$/.test(v.box)
  )
    throw new InputError("Update Roam to enable encryption.");
  return { pub: v.pub, salt: v.salt, box: v.box };
}
const isCredential = (v) =>
  typeof v === "string" && /^[A-Za-z0-9+/]{43}=$/.test(v);
async function passwordHash(value, salt) {
  return derive(value, salt, 64, { N: 32768, r: 8, p: 2, maxmem: 67108864 });
}
export async function dispatch(input, cookie, storage = withStore) {
  const op = input.op,
    signing = op === "signup" || op === "login";
  const prior = hash(cookie || "");
  const username = typeof input.user === "string" ? input.user.trim() : "";
  if (!cookie && !signing) return { signin: true, local: true };
  if (
    signing &&
    (!/^[a-z0-9_]{3,30}$/i.test(username) ||
      !isCredential(input.password) ||
      input.version !== 2)
  )
    throw new InputError(
      "Refresh Roam to use the encrypted version and check your username.",
    );
  // Reuse a single password derivation if a concurrent storage edit needs a retry.
  const newSalt = signing ? token() : null;
  let lastSalt, derived;
  return storage(!["state", "lookup"].includes(op), async (db) => {
    const sql = db.raw;
    let owner = sql
      .prepare("SELECT owner FROM sessions WHERE hash=? AND expires>?")
      .get(prior, Date.now())?.owner;
    let newCookie;
    if (signing) {
      const handle = username.toLowerCase();
      const existing = sql
        .prepare("SELECT * FROM users WHERE handle=?")
        .get(handle);
      const stored =
        existing &&
        sql
          .prepare("SELECT vault FROM keysafe WHERE owner=?")
          .get(existing.uid);
      const legacy = existing && !stored;
      if (legacy && !input.previous) return { upgrade: true };
      if (
        legacy &&
        (typeof input.previous !== "string" || input.previous.length > 128)
      )
        throw new InputError("Incorrect username or password.");
      const salt = existing?.salt || newSalt;
      if (salt !== lastSalt) {
        derived = await passwordHash(
          legacy ? input.previous : input.password,
          salt,
        );
        lastSalt = salt;
      }
      if (existing) {
        if (!timingSafeEqual(derived, Buffer.from(existing.digest, "hex")))
          throw new InputError(
            op === "signup"
              ? "That username is taken. Log in or choose a different username."
              : "Incorrect username or password.",
          );
        owner = existing.uid;
      } else if (op === "signup" && !input.previous) owner = token();
      else throw new InputError("Incorrect username or password.");
      const vault = stored
        ? JSON.parse(stored.vault)
        : validateVault(input.vault);
      const migrated = legacy && (await passwordHash(input.password, newSalt));
      sql.exec("BEGIN IMMEDIATE");
      try {
        if (!existing)
          sql
            .prepare("INSERT INTO users VALUES(?,?,?,?)")
            .run(owner, handle, salt, derived.toString("hex"));
        if (legacy) {
          sql
            .prepare("UPDATE users SET salt=?,digest=? WHERE uid=?")
            .run(newSalt, migrated.toString("hex"), owner);
          sql.prepare("DELETE FROM sessions WHERE owner=?").run(owner);
        }
        if (!stored)
          sql
            .prepare("INSERT INTO keysafe VALUES(?,?,?)")
            .run(owner, vault.pub, JSON.stringify(vault));
        let data = await action(db, owner, { op: "state" });
        if (!data.me) {
          data = await action(db, owner, {
            op: "register",
            name: input.name?.trim() || username,
            avatar: input.avatar ?? "0",
          });
        }
        newCookie = token();
        sql.prepare("DELETE FROM sessions WHERE hash=?").run(prior);
        sql
          .prepare("INSERT INTO sessions VALUES(?,?,?)")
          .run(hash(newCookie), owner, Date.now() + ttl * 1000);
        sql.exec("COMMIT");
        return { ...data, local: true, newCookie, vault, created: !existing };
      } catch (err) {
        sql.exec("ROLLBACK");
        throw err;
      }
    }
    if (!owner) return { signin: true, local: true };
    const self = sql.prepare("SELECT id FROM people WHERE owner=?").get(owner);
    if (
      input.version !== 2 ||
      !self ||
      (op !== "state" && input.acting !== self.id)
    )
      throw new InputError(
        "Your session changed. Refresh Roam and sign in again.",
      );
    if (op === "deleteAccount") {
      if (input.confirm !== "DELETE" || !isCredential(input.password))
        throw new InputError("Enter your password and type DELETE.");
      const account = sql
        .prepare("SELECT salt,digest FROM users WHERE uid=?")
        .get(owner);
      const proof = await passwordHash(input.password, account.salt);
      if (!timingSafeEqual(proof, Buffer.from(account.digest, "hex")))
        throw new InputError("Incorrect password.");
      removeAccount(db, owner);
      return { signin: true, deleted: true, newCookie: "" };
    }
    if (op === "logout") {
      const row = sql.prepare("SELECT id FROM people WHERE owner=?").get(owner);
      if (row) await action(db, owner, { op: "stop" });
      sql.prepare("DELETE FROM sessions WHERE hash=?").run(prior);
      return { signin: true, local: true, newCookie: "" };
    }
    const data = await action(db, owner, input);
    return { ...data, local: true, newCookie };
  });
}
export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "private, no-store");
  const reply = (s, data) => {
    res.statusCode = s;
    res.end(JSON.stringify(data));
  };
  if (req.method === "GET") {
    try {
      if (
        req.headers["user-agent"]?.startsWith("vercel-cron/") ||
        new URL(req.url, "https://roam.invalid").searchParams.has("expire")
      ) {
        // Idempotent, time-based expiry only. Never accepts account IDs or timestamps.
        await withStore(false, async () => null);
        return reply(200, { status: "ready" });
      }
      if (req.query?.health === "store" || req.url.includes("health=store")) {
        await withStore(false, async (db) => db.raw.prepare("SELECT 1").get());
        return reply(200, { status: "ready", storage: "connected" });
      }
      return reply(200, { status: "ready" });
    } catch {
      return reply(503, { status: "unavailable" });
    }
  }
  if (
    req.method !== "POST" ||
    !req.headers["content-type"]?.startsWith("application/json") ||
    req.headers["sec-fetch-site"] === "cross-site"
  )
    return reply(403, { error: "Invalid request." });
  try {
    if (
      req.headers.origin &&
      new URL(req.headers.origin).host !== req.headers.host
    )
      return reply(403, { error: "Origin mismatch." });
    if (+req.headers["content-length"] > 50000)
      return reply(413, { error: "Request too large." });
    let body = req.body;
    if (body == null) {
      let s = "";
      for await (const part of req) {
        s += part;
        if (s.length > 50000)
          return reply(413, { error: "Request too large." });
      }
      body = s;
    }
    if (typeof body === "string" || Buffer.isBuffer(body))
      body = JSON.parse(body.toString());
    if (!body || JSON.stringify(body).length > 50000)
      throw new InputError("Invalid request.");
    if (
      ["login", "signup", "lookup", "request", "deleteAccount"].includes(
        body.op,
      )
    ) {
      const source =
        (req.headers["x-vercel-forwarded-for"] ||
          req.socket.remoteAddress ||
          "local") +
        ":" +
        body.op;
      const current = attempts.get(source) || { n: 0, until: 0 };
      if (current.until < Date.now()) {
        current.n = 0;
        current.until = Date.now() + 60000;
      }
      if (attempts.size > 5000) attempts.clear();
      attempts.set(source, current);
      if (++current.n > 15)
        return reply(429, { error: "Too many attempts. Wait a minute." });
    }
    const cookie = req.headers.cookie?.match(
      /(?:^|;\s*)roamPrivate=([a-f0-9]{64})(?:;|$)/,
    )?.[1];
    const { newCookie, ...data } = await dispatch(body, cookie);
    if (newCookie !== undefined)
      res.setHeader(
        "Set-Cookie",
        "roamPrivate=" +
          newCookie +
          "; HttpOnly; Path=/; SameSite=Strict; Max-Age=" +
          (newCookie ? ttl : 0) +
          (process.env.VERCEL || req.socket.encrypted ? "; Secure" : ""),
      );
    return reply(
      data.signin && !["state", "logout", "deleteAccount"].includes(body.op)
        ? 401
        : 200,
      data,
    );
  } catch (e) {
    if (e instanceof SyntaxError)
      return reply(400, { error: "Invalid request." });
    if (e instanceof InputError) return reply(400, { error: e.message });
    console.error(
      "Roam storage failure",
      e.stage || "request",
      e.constructor?.name,
      e.code || "",
    );
    reply(503, { error: "Sync unavailable. Please try again." });
  }
}
