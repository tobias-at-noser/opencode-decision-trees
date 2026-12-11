import { Database } from 'bun:sqlite'
import { lstatSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import type { Records } from './types.ts'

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

export function openStorage(directory: string) {
  if (!isAbsolute(directory)) throw new Error('Ein absoluter Workspace-Pfad ist erforderlich.')
  let path = join(directory, '.session-tree', 'workspace.sqlite')
  let db: Database | undefined
  const failure = (error: unknown) => new Error(`SQLite-Ablage ${path}: ${(error as Error).message}`, { cause: error })
  try {
    const dir = join(realpathSync(directory), '.session-tree')
    path = join(dir, 'workspace.sqlite')
    try { mkdirSync(dir, { mode: 0o700 }) } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error }
    if (!lstatSync(dir).isDirectory()) throw new Error('Ablage ist kein lokales Verzeichnis.')
    let existing = false
    for (const file of [path, `${path}-journal`, `${path}-wal`, `${path}-shm`]) {
      const entry = lstatSync(file, { throwIfNoEntry: false })
      if (entry && (!entry.isFile() || entry.nlink !== 1)) throw new Error(`Keine reguläre Einzeldatei: ${file}`)
      if (file === path) existing = Boolean(entry)
    }
    try { writeFileSync(join(dir, '.gitignore'), '*\n', { flag: 'wx', mode: 0o600 }) }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error }
    db = new Database(path, { create: !existing, strict: true })
    db.exec('PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;')
    if (db.query<{ journal_mode: string }, []>('PRAGMA journal_mode').get()!.journal_mode !== 'delete') {
      throw new Error('Nur SQLite-Journalmodus DELETE ist unterstützt.')
    }
    db.transaction(() => {
      const { user_version: version } = db!.query<{ user_version: number }, []>('PRAGMA user_version').get()!
      if (version < 0 || version > migrations.length) throw new Error(`Nicht unterstützte Schema-Version ${version}.`)
      const { application_id: owner } = db!.query<{ application_id: number }, []>('PRAGMA application_id').get()!
      if (version === 0 ? existing || owner !== 0 || db!.query('SELECT name FROM sqlite_schema LIMIT 1').get() : owner !== applicationId) {
        throw new Error('Unbekannte Datenbank, keine Neuinitialisierung.')
      }
      if (version === 0) db!.exec(`PRAGMA application_id=${applicationId}`)
      for (let i = version; i < migrations.length; i++) {
        db!.exec(migrations[i]); db!.exec(`PRAGMA user_version=${i + 1}`)
      }
    }).immediate()
  } catch (error) {
    db?.close()
    throw failure(error)
  }

  const database = db!
  const table = (kind: string) => ['acceptance', 'export'].includes(kind) ? 'receipts' : 'records'
  const run = <T>(fn: () => T, mode: 'deferred' | 'immediate'): T => {
    try { return database.transaction(fn)[mode]() }
    catch (error) { throw (error as NodeJS.ErrnoException).code?.startsWith('SQLITE_') ? failure(error) : error }
  }
  return {
    path,
    close: () => database.close(),
    read: <T>(fn: () => T) => run(fn, 'deferred'),
    write: <T>(fn: () => T) => run(fn, 'immediate'),
    revision: () => database.query<{ value: number }, []>("SELECT value FROM meta WHERE key='revision'").get()!.value,
    tick: () => database.query<{ value: number }, []>("UPDATE meta SET value=value+1 WHERE key='revision' RETURNING value").get()!.value,
    list: <K extends keyof Records>(kind: K): Records[K][] => database.query<{ data: string }, [string]>(`SELECT data FROM ${table(kind)} WHERE kind=? ORDER BY rowid`).all(kind).map((row) => JSON.parse(row.data)),
    get: <K extends keyof Records>(kind: K, id: string): Records[K] | null => JSON.parse(database.query<{ data: string }, [string, string]>(`SELECT data FROM ${table(kind)} WHERE kind=? AND id=?`).get(kind,id)?.data ?? 'null'),
    put: <K extends keyof Records>(kind: K, value: Records[K]) => database.query(`INSERT INTO ${table(kind)} VALUES (?,?,?) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data`).run(kind,value.id,JSON.stringify(value)),
  }
}
