import { test } from 'bun:test'
import { Database } from 'bun:sqlite'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openWorkspace } from '../core/workspace.ts'

type Workspace = ReturnType<typeof openWorkspace>

const tmp = () => mkdtempSync(join(process.env.SESSION_TREE_TEST_PARENT ?? tmpdir(), 'storage-'))
const worker = fileURLToPath(new URL('./storage-worker.ts', import.meta.url))
const spawn = (dir: string, preview: string, marker = '', gate = '') => Bun.spawn([process.execPath, worker, dir, preview, marker, gate], { stderr: 'inherit', stdout: 'pipe' })
async function waitForFile(path: string) {
  for (let i = 0; i < 250; i++) { if (existsSync(path)) return; await Bun.sleep(10) }
  assert.fail(`Nicht beobachtet: ${path}`)
}
function stage(w: Workspace, rootId: string, suffix: string) {
  const p = w.propose(w.beginRun('s', { messageIds: ['m'] })!, {
    sources: [{ sessionId: 's', messageIds: ['m'] }],
    operations: [1, 2].map((n) => ({ kind: 'create', parentId: rootId, title: `${suffix}-${n}`, body: 'Inhalt', typeId: 'builtin.result' })),
  })
  return w.preview(p.id)
}

test('Rollback-Journal: Prozessabbruch vor/nach Commit und konkurrierende Wiederholung', async () => {
  const dir = tmp()
  const w = openWorkspace(dir)
  const processes = []
  let reader
  try {
    const root = w.createRoot({ title: 'Testuntersuchung', body: 'SQLite-Profil' })
    w.bindSession({ sessionId: 's', nodeId: root.id })
    const preview = stage(w, root.id, 'Stichprobe')
    const old = w.project()
    reader = new Database(w.path)
    assert.equal(reader.query<{ journal_mode: string }, []>('PRAGMA journal_mode').get()?.journal_mode, 'delete')
    assert.equal(reader.query<{ user_version: number }, []>('PRAGMA user_version').get()?.user_version, 2)
    const gate = join(dir, 'before')
    const before = spawn(dir, preview.id, '', gate); processes.push(before)
    await waitForFile(`${gate}.ready`)
    reader.exec('BEGIN'); reader.query('SELECT data FROM records').all() // shared lock prevents writer COMMIT in DELETE mode
    writeFileSync(gate, '')
    await waitForFile(`${w.path}-journal`)
    before.kill(9); assert.equal(await before.exited, 137)
    assert(existsSync(`${w.path}-journal`))
    reader.close(); reader = null
    const recovered = openWorkspace(dir)
    assert.deepEqual(recovered.project(), old)
    recovered.close()

    const marker = join(dir, 'committed')
    const after = spawn(dir, preview.id, marker); processes.push(after)
    await waitForFile(marker)
    after.kill(9); assert.equal(await after.exited, 137)
    const committed = openWorkspace(dir)
    assert.deepEqual(committed.project().nodes.map((n) => n.status), ['offen', 'geprüft', 'geprüft'])
    assert.equal(committed.project().proposals[0].status, 'accepted')
    const revision = committed.project().revision
    const repeated = committed.accept(preview.id)
    assert.equal(repeated.status, 'accepted')
    assert.equal(repeated.revision, revision)
    assert.equal(committed.project().revision, revision)
    committed.close()
    assert(!existsSync(`${w.path}-journal`))
    assert(!existsSync(`${w.path}-wal`))
    assert(!existsSync(`${w.path}-shm`))

    const parallel = stage(w, root.id, 'Parallel')
    const writers = [spawn(dir, parallel.id), spawn(dir, parallel.id)]
    processes.push(...writers)
    const receipts = await Promise.all(writers.map(async (p) => JSON.parse(await new Response(p.stdout).text())))
    assert.deepEqual(await Promise.all(writers.map((p) => p.exited)), [0, 0])
    assert.deepEqual(receipts[0], receipts[1])
    assert.equal(w.project().nodes.filter((n) => n.title.startsWith('Parallel-')).length, 2)

    const compete = (body: string) => {
      const edit = w.propose(w.beginRun('s', { messageIds: ['m'] })!, { sources: [{ sessionId: 's', messageIds: ['m'] }], operations: [{ kind: 'edit', id: root.id, title: root.title, body, typeId: null }] })
      return w.preview(edit.id).id
    }
    const [left, right] = [compete('Links'), compete('Rechts')]
    const contenders = [spawn(dir, left), spawn(dir, right)]; processes.push(...contenders)
    const decisions = await Promise.all(contenders.map(async (p) => JSON.parse(await new Response(p.stdout).text())))
    assert.deepEqual(decisions.map((d) => d.status).sort(), ['accepted', 'conflict'])
    assert.equal(w.project().nodes.find((n) => n.id === root.id)!.body, decisions[0].status === 'accepted' ? 'Links' : 'Rechts')
  } finally {
    for (const process of processes) if (process.exitCode === null) process.kill(9)
    reader?.close(); w.close(); rmSync(dir, { recursive: true, force: true })
  }
}, 15000)

test('Migration und Fehler mit Pfad, kein Ersatz und keine Neuinitialisierung', () => {
  const dir = tmp()
  let w: Workspace | null = null
  try {
    const storage = join(dir, '.session-tree')
    const dbPath = join(storage, 'workspace.sqlite')
    writeFileSync(storage, 'blockiert')
    assert.throws(() => openWorkspace(dir), /workspace\.sqlite.*kein lokales Verzeichnis/)
    rmSync(storage)
    w = openWorkspace(dir)
    const root = w.createRoot({ title: 'Testuntersuchung', body: 'Migrationsfixture' })
    w.close(); w = null
    const db = new Database(dbPath)
    db.exec('DROP TABLE receipts; PRAGMA user_version=1'); db.close()
    w = openWorkspace(dir)
    assert.deepEqual(w.project().nodes, [root])
    mkdirSync(`${dbPath}-journal`)
    assert.throws(() => w!.saveEdit(root.id, { title: root.title, body: 'nicht gespeichert' }), /SQLite-Ablage .*workspace\.sqlite:/)
    rmSync(`${dbPath}-journal`, { recursive: true })
    assert.deepEqual(w.project().nodes, [root])
    w.close(); w = null
    const future = new Database(dbPath)
    future.exec('PRAGMA user_version=999'); future.close()
    assert.throws(() => openWorkspace(dir), /workspace\.sqlite.*Schema-Version 999/)
    const persisted = new Database(dbPath)
    assert.equal(persisted.query<{ user_version: number }, []>('PRAGMA user_version').get()?.user_version, 999)
    assert.equal(persisted.query<{ n: number }, []>("SELECT count(*) AS n FROM records WHERE kind='node'").get()?.n, 1)
    persisted.close()
    truncateSync(dbPath, 0)
    assert.throws(() => openWorkspace(dir), /workspace\.sqlite.*keine Neuinitialisierung/)
  } finally { w?.close(); rmSync(dir, { recursive: true, force: true }) }
})
