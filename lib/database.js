import { expire } from "./privacy.js";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
const schema = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
export function database(path = ":memory:") {
  const raw = new DatabaseSync(path);
  raw.exec("PRAGMA busy_timeout=3000; PRAGMA secure_delete=ON;" + schema);
  return {
    raw,
    prepare(sql) {
      const s = raw.prepare(sql);
      return {
        bind(...args) {
          return {
            first: () => s.get(...args),
            all: () => ({ results: s.all(...args) }),
            run: () => ({ meta: s.run(...args) }),
          };
        },
      };
    },
    batch(queries) {
      raw.exec("BEGIN IMMEDIATE");
      try {
        const results = queries.map((q) => q.run());
        raw.exec("COMMIT");
        return results;
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
let disk,
  queue = Promise.resolve();
export async function withStore(write, fn, provider) {
  if (!process.env.VERCEL && !provider) {
    disk ??= database(process.env.ROAM_FILE || "roam.sqlite");
    const r = queue.then(() => {
      expire(disk);
      return fn(disk);
    });
    queue = r.catch(() => {});
    return r;
  }
  if (!provider && !process.env.BLOB_READ_WRITE_TOKEN)
    throw Error("Private storage unavailable");
  const { get, put, head, BlobNotFoundError, BlobPreconditionFailedError } =
    provider || (await import("@vercel/blob"));
  const file =
    process.env.VERCEL_ENV === "production"
      ? "roam/main.sqlite"
      : "roam/test.sqlite";
  const deadline = Date.now() + 20000;
  const signal = () =>
    AbortSignal.timeout(Math.max(1, Math.min(7000, deadline - Date.now())));
  for (let attempt = 0; attempt < 4 && Date.now() < deadline; attempt++) {
    const dir = mkdtempSync(join(tmpdir(), "roam-")),
      path = join(dir, "state.db");
    let stage = "metadata";
    try {
      // Read the storage API's version *before* downloading the bytes. The
      // download response can have a different, CDN-generated HTTP ETag.
      // A write after this HEAD will fail our conditional PUT and be retried.
      let version;
      if (write && head) {
        try {
          const meta = await head(file, { abortSignal: signal() });
          version = meta?.etag;
          if (!version) throw Error("Missing storage version");
        } catch (e) {
          if (!BlobNotFoundError || !(e instanceof BlobNotFoundError)) throw e;
        }
      }
      stage = "read";
      const current = await get(file, {
        access: "private",
        useCache: false,
        abortSignal: signal(),
      });
      if (write && head && Boolean(current) !== Boolean(version)) {
        await current?.stream?.cancel?.();
        continue;
      }
      if (current) {
        if (!head) version = current.blob?.etag;
        if (current.statusCode !== 200 || (write && !version))
          throw Error("Unreadable version");
        writeFileSync(
          path,
          Buffer.from(await new Response(current.stream).arrayBuffer()),
          { mode: 0o600 },
        );
      }
      stage = "sqlite";
      const db = database(path);
      let result, cleanup;
      try {
        cleanup = current || write ? expire(db) : false;
        // Repeat as a conditional write with the origin version before cleanup.
        if (cleanup && !write) {
          write = true;
          continue;
        }
        result = await fn(db);
      } finally {
        db.raw.close();
      }
      if (!write) return result;
      stage = "write";
      try {
        await put(file, readFileSync(path), {
          abortSignal: signal(),
          access: "private",
          addRandomSuffix: false,
          ...(current ? { ifMatch: version } : { allowOverwrite: false }),
          contentType: "application/octet-stream",
        });
        return result;
      } catch (e) {
        if (
          !(e instanceof BlobPreconditionFailedError) &&
          !(current == null && /exists/i.test(e.message))
        )
          throw e;
      }
    } catch (error) {
      if (error && typeof error === "object" && Object.isExtensible(error))
        error.stage = stage;
      throw error;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    await pause(80 * (attempt + 1) + Math.random() * 170);
  }
  throw Object.assign(Error("Conflicting changes"), {
    stage: "write-conflict",
  });
}
