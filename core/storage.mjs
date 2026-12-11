import { Database } from 'bun:sqlite'
import { lstatSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

const applicationId = 0x53545245 // STRE
const migrations = [
  `CREATE TABLE meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL) STRICT;
   INSERT INTO meta VALUES ('revision', 0);
   CREATE TABLE records (
     kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)),
     PRIMARY KEY(kind,id)
   ) STRICT;`,
  `CREATE TABLE receipts (
     kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)),
     PRIMARY KEY(kind,id)
   ) STRICT;`,
]

export function openStorage(directory) {
  if (!isAbsolute(directory)) throw new Error('Ein absoluter Workspace-Pfad ist erforderlich.')
  let path = join(directory, '.session-tree', 'workspace.sqlite')
  let db
  const failure = (error) => new Error(`SQLite-Ablage ${path}: ${error.message}`, { cause: error })
  try {
    const dir = join(realpathSync(directory), '.session-tree')
    path = join(dir, 'workspace.sqlite')
    try { mkdirSync(dir, { mode: 0o700 }) } catch (error) { if (error.code !== 'EEXIST') throw error }
    if (!lstatSync(dir).isDirectory()) throw new Error('Ablage ist kein lokales Verzeichnis.')
    let existing = false
    for (const file of [path, `${path}-journal`, `${path}-wal`, `${path}-shm`]) {
      const entry = lstatSync(file, { throwIfNoEntry: false })
      if (entry && (!entry.isFile() || entry.nlink !== 1)) throw new Error(`Keine reguläre Einzeldatei: ${file}`)
      if (file === path) existing = Boolean(entry)
    }
    try { writeFileSync(join(dir, '.gitignore'), '*\n', { flag: 'wx', mode: 0o600 }) }
    catch (error) { if (error.code !== 'EEXIST') throw error }
    db = new Database(path, { create: !existing, strict: true })
    db.exec('PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;')
    if (db.query('PRAGMA journal_mode').get().journal_mode !== 'delete') {
      throw new Error('Nur SQLite-Journalmodus DELETE ist unterstützt.')
    }
    db.transaction(() => {
      const { user_version: version } = db.query('PRAGMA user_version').get()
      if (version < 0 || version > migrations.length) throw new Error(`Nicht unterstützte Schema-Version ${version}.`)
      const { application_id: owner } = db.query('PRAGMA application_id').get()
      if (version === 0 ? existing || owner !== 0 || db.query('SELECT name FROM sqlite_schema LIMIT 1').get() : owner !== applicationId) {
        throw new Error('Unbekannte Datenbank, keine Neuinitialisierung.')
      }
      if (version === 0) db.exec(`PRAGMA application_id=${applicationId}`)
      for (let i = version; i < migrations.length; i++) {
        db.exec(migrations[i]); db.exec(`PRAGMA user_version=${i + 1}`)
      }
    }).immediate()
  } catch (error) {
    db?.close()
    throw failure(error)
  }

  const table = (kind) => ['acceptance', 'export'].includes(kind) ? 'receipts' : 'records'
  const run = (fn, mode) => {
    try { return db.transaction(fn)[mode]() }
    catch (error) { throw error.code?.startsWith('SQLITE_') ? failure(error) : error }
  }
  return {
    path,
    close: () => db.close(),
    read: (fn) => run(fn, 'deferred'),
    write: (fn) => run(fn, 'immediate'),
    revision: () => db.query("SELECT value FROM meta WHERE key='revision'").get().value,
    tick: () => db.query("UPDATE meta SET value=value+1 WHERE key='revision' RETURNING value").get().value,
    list: (kind) => db.query(`SELECT data FROM ${table(kind)} WHERE kind=? ORDER BY rowid`).all(kind).map((row) => JSON.parse(row.data)),
    get: (kind,id) => JSON.parse(db.query(`SELECT data FROM ${table(kind)} WHERE kind=? AND id=?`).get(kind,id)?.data ?? 'null'),
    put: (kind,value) => db.query(`INSERT INTO ${table(kind)} VALUES (?,?,?) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data`).run(kind,value.id,JSON.stringify(value)),
  }
}
