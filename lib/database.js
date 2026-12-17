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
    const r = queue.then(() => fn(disk));
    queue = r.catch(() => {});
    return r;
  }
  if (!provider && !process.env.BLOB_READ_WRITE_TOKEN)
    throw Error("Private storage unavailable");
  const { get, put, BlobPreconditionFailedError } =
    provider || (await import("@vercel/blob"));
  const file =
    process.env.VERCEL_ENV === "production"
      ? "roam/main.sqlite"
      : "roam/test.sqlite";
  for (let attempt = 0; attempt < 6; attempt++) {
    const dir = mkdtempSync(join(tmpdir(), "roam-")),
      path = join(dir, "state.db");
    try {
      const current = await get(file, { access: "private", useCache: false });
      if (current) {
        if (current.statusCode !== 200 || !current.blob?.etag)
          throw Error("Unreadable version");
        writeFileSync(
          path,
          Buffer.from(await new Response(current.stream).arrayBuffer()),
          { mode: 0o600 },
        );
      }
      const db = database(path);
      let result;
      try {
        if (write)
          db.raw
            .prepare("DELETE FROM sessions WHERE expires<=?")
            .run(Date.now());
        result = await fn(db);
      } finally {
        db.raw.close();
      }
      if (!write) return result;
      try {
        await put(file, readFileSync(path), {
          access: "private",
          addRandomSuffix: false,
          allowOverwrite: Boolean(current),
          ...(current ? { ifMatch: current.blob.etag } : {}),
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
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    await pause(80 * (attempt + 1) + Math.random() * 170);
  }
  throw Error("Conflicting changes");
}
