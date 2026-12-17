// Keep only current friends in every consent list, even in the stored record.
// A new invitation never implies consent to previous notifications.
export function pruneLists(db, id, removed) {
  const sql = db.raw;
  const row = sql.prepare("SELECT prefs FROM people WHERE id=?").get(id);
  if (!row) return;
  const allowed = new Set(
    sql
      .prepare("SELECT a,b FROM links WHERE accepted=1 AND (a=? OR b=?)")
      .all(id, id)
      .map((l) => (l.a === id ? l.b : l.a)),
  );
  if (removed) allowed.delete(removed);
  const p = JSON.parse(row.prefs);
  const keep = (list) => (list || []).filter((i) => allowed.has(i));
  for (const k of ["groups", "places"])
    for (const item of p[k] || []) item.members = keep(item.members);
  if (p.trusted) p.trusted = keep(p.trusted);
  if (p.checkin) {
    p.checkin.members = keep(p.checkin.members);
    if (!p.checkin.members.length) p.checkin = null;
  }
  const next = JSON.stringify(p);
  if (next !== row.prefs)
    sql.prepare("UPDATE people SET prefs=? WHERE id=?").run(next, id);
}
export const SOS_LIFETIME = 3600000;
export function expire(db, now = Date.now()) {
  const sql = db.raw;
  let changed = 0;
  function run(query, ...args) {
    changed += sql.prepare(query).run(...args).changes;
  }
  if (!sql.prepare("SELECT 1 FROM privacy_schema WHERE version=2").get()) {
    // Pre-encryption sessions and grants must never be resumed by an older client.
    run("DELETE FROM sessions WHERE owner NOT IN (SELECT owner FROM keysafe)");
    run(
      "DELETE FROM access WHERE sender IN (SELECT id FROM people WHERE owner NOT IN (SELECT owner FROM keysafe))",
    );
    for (const { id } of sql.prepare("SELECT id FROM people").all())
      pruneLists(db, id);
    run(
      "UPDATE events SET body='{}' WHERE kind='sos' AND json_type(body,'$.fix') IS NOT NULL",
    );
    run("INSERT INTO privacy_schema VALUES (2)");
  }
  run("DELETE FROM sessions WHERE expires<=?", now);
  run("DELETE FROM access WHERE expires<=?", now);
  run(
    `UPDATE people SET session=NULL,fix=NULL,updated=0,prefs=json_remove(prefs,'$.zones')
    WHERE (session IS NOT NULL OR fix IS NOT NULL OR updated!=0 OR json_type(prefs,'$.zones') IS NOT NULL)
    AND NOT EXISTS(SELECT 1 FROM access WHERE sender=people.id AND expires>?)`,
    now,
  );
  run(
    `UPDATE events SET body='{}' WHERE kind='sos' AND at<=? AND body!='{}'`,
    now - SOS_LIFETIME,
  );
  return changed > 0;
}
export function unlink(db, a, b) {
  const sql = db.raw;
  sql
    .prepare("DELETE FROM links WHERE (a=? AND b=?) OR (a=? AND b=?)")
    .run(a, b, b, a);
  for (const table of ["access", "events"])
    sql
      .prepare(
        "DELETE FROM " +
          table +
          " WHERE (sender=? AND receiver=?) OR (sender=? AND receiver=?)",
      )
      .run(a, b, b, a);
  for (const [id, other] of [
    [a, b],
    [b, a],
  ]) {
    pruneLists(db, id, other);
    sql
      .prepare(
        `UPDATE people SET fix=json_remove(fix,?) WHERE id=? AND fix IS NOT NULL`,
      )
      .run("$." + other, id);
    sql
      .prepare(
        `UPDATE people SET session=NULL,fix=NULL,updated=0,prefs=json_remove(prefs,'$.zones')
      WHERE id=? AND NOT EXISTS(SELECT 1 FROM access WHERE sender=?)`,
      )
      .run(id, id);
  }
}
export function removeAccount(db, owner) {
  const sql = db.raw;
  const id = sql.prepare("SELECT id FROM people WHERE owner=?").get(owner)?.id;
  sql.exec("BEGIN IMMEDIATE");
  try {
    if (id) {
      for (const { a, b } of sql
        .prepare("SELECT a,b FROM links WHERE a=? OR b=?")
        .all(id, id))
        unlink(db, id, a === id ? b : a);
      for (const table of ["access", "events"])
        sql
          .prepare("DELETE FROM " + table + " WHERE sender=? OR receiver=?")
          .run(id, id);
      for (const p of sql
        .prepare("SELECT id FROM people WHERE id!=? AND instr(prefs,?)>0")
        .all(id, id))
        pruneLists(db, p.id, id);
    }
    for (const table of ["sessions", "keysafe", "people"])
      sql.prepare("DELETE FROM " + table + " WHERE owner=?").run(owner);
    sql.prepare("DELETE FROM users WHERE uid=?").run(owner);
    sql.exec("COMMIT");
  } catch (e) {
    sql.exec("ROLLBACK");
    throw e;
  }
}
