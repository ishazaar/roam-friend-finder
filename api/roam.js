import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { action, InputError } from "../lib/service.js";
import { withStore } from "../lib/database.js";
const derive = promisify(scrypt),
  hash = (x) => createHash("sha256").update(x).digest("hex");
const token = () => randomBytes(32).toString("hex"),
  ttl = 30 * 86400;
const attempts = new Map();
export async function dispatch(input, cookie, storage = withStore) {
  const op = input.op,
    signing = op === "signup" || op === "login";
  const prior = hash(cookie || "");
  if (!cookie && !signing) return { signin: true, local: true };
  if (
    signing &&
    (!/^[a-z0-9_]{3,30}$/i.test(input.user || "") ||
      typeof input.password !== "string" ||
      input.password.length < 10 ||
      input.password.length > 128)
  )
    throw new InputError(
      "Use a valid username and a password of 10–128 characters.",
    );
  return storage(!["state", "lookup"].includes(op), async (db) => {
    const sql = db.raw;
    let owner = sql
      .prepare("SELECT owner FROM sessions WHERE hash=? AND expires>?")
      .get(prior, Date.now())?.owner;
    let newCookie;
    if (signing) {
      const handle = input.user.toLowerCase(),
        existing = sql
          .prepare("SELECT * FROM users WHERE handle=?")
          .get(handle);
      const salt = existing?.salt || token();
      const key = await derive(input.password, salt, 64, {
        N: 32768,
        r: 8,
        p: 2,
        maxmem: 67108864,
      });
      if (op === "signup") {
        if (existing) throw new InputError("That username is taken.");
        owner = token();
        sql
          .prepare("INSERT INTO users VALUES(?,?,?,?)")
          .run(owner, handle, salt, key.toString("hex"));
      } else {
        if (
          !existing ||
          !timingSafeEqual(key, Buffer.from(existing.digest, "hex"))
        )
          throw new InputError("Incorrect username or password.");
        owner = existing.uid;
      }
      newCookie = token();
      sql.prepare("DELETE FROM sessions WHERE hash=?").run(prior);
      sql
        .prepare("INSERT INTO sessions VALUES(?,?,?)")
        .run(hash(newCookie), owner, Date.now() + ttl * 1000);
    }
    if (!owner) return { signin: true, local: true };
    if (op === "logout") {
      const row = sql.prepare("SELECT id FROM people WHERE owner=?").get(owner);
      if (row) await action(db, owner, { op: "stop" });
      sql.prepare("DELETE FROM sessions WHERE hash=?").run(prior);
      return { signin: true, local: true, newCookie: "" };
    }
    const data = await action(db, owner, signing ? { op: "state" } : input);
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
    if (["login", "signup", "lookup", "request"].includes(body.op)) {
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
      /(?:^|;\s*)roamSid=([a-f0-9]{64})(?:;|$)/,
    )?.[1];
    const { newCookie, ...data } = await dispatch(body, cookie);
    if (newCookie !== undefined)
      res.setHeader(
        "Set-Cookie",
        "roamSid=" +
          newCookie +
          "; HttpOnly; Path=/; SameSite=Strict; Max-Age=" +
          (newCookie ? ttl : 0) +
          (process.env.VERCEL || req.socket.encrypted ? "; Secure" : ""),
      );
    return reply(data.signin ? 401 : 200, data);
  } catch (e) {
    if (e instanceof InputError || e instanceof SyntaxError)
      return reply(400, { error: e.message });
    console.error("Roam storage failure", e.name, e.code || "");
    reply(503, { error: "Sync unavailable. Please try again." });
  }
}
