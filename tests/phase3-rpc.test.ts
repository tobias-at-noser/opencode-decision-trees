import { test } from 'bun:test'
import { Database } from 'bun:sqlite'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { openWorkspace } from '../core/workspace.ts'
import { NativeReviewRpc, TreeRpc } from '../plugin/rpc.ts'
import plugin from '../plugin/server.ts'

test('the tree map protocol exposes challenge, map and review with strict schemas', () => {
  assert.equal(NativeReviewRpc.id, 'sessionbaum-native-review')
  assert.notEqual(NativeReviewRpc.id as string, TreeRpc.id)
  assert.deepEqual(Object.keys(NativeReviewRpc.methods), ['challenge', 'map', 'preview', 'accept'])
  const input = NativeReviewRpc.methods.challenge.input
  assert.deepEqual(input, NativeReviewRpc.events.confirmed.schema)
  assert.equal(input.additionalProperties, false)
  assert.deepEqual(input.required, ['nonce'])
  assert.deepEqual(input.properties.nonce, { type: 'string', minLength: 64, maxLength: 64 })
  assert.equal(NativeReviewRpc.methods.map.output.additionalProperties, false)
  assert.equal(NativeReviewRpc.methods.map.output.properties.nodes.items.additionalProperties, false)
  assert.deepEqual(NativeReviewRpc.methods.map.input.required, ['sessionId'])
  assert.equal(NativeReviewRpc.methods.map.input.additionalProperties, false)
})

test('the tree map uses the setup workspace and emits only the challenge nonce', async () => {
  const dirs = [mkdtempSync(join(process.env.SESSION_TREE_TEST_PARENT ?? tmpdir(), 'map-a-')), mkdtempSync(join(process.env.SESSION_TREE_TEST_PARENT ?? tmpdir(), 'map-b-'))]
  const cleanup: (() => Promise<void> | void)[] = []
  try {
    const workspace = openWorkspace(dirs[0])
    const root = workspace.createRoot({ title: 'Root', body: 'private root body' })
    workspace.bindSession({ sessionId: 'private-session', nodeId: root.id })
    const run = workspace.beginRun('private-session', { messageIds: ['private-message'] })!
    const sources = [{ sessionId: 'private-session', messageIds: ['private-message'] }]
    const proposal = workspace.propose(run, { operations: [{ kind: 'create', parentId: root.id, title: 'Pending', body: 'private pending body', typeId: 'builtin.result' }], sources })
    const conflicted = workspace.propose(run, { operations: [{ kind: 'edit', id: root.id, title: 'Other title', body: 'Other body', typeId: null }], sources })
    const oldPreview = workspace.preview(conflicted.id)
    workspace.saveEdit(root.id, { title: 'Current title', body: 'private root body' })
    assert.equal(workspace.accept(oldPreview.id).status, 'conflict')
    const rejected = workspace.propose(run, { operations: [{ kind: 'create', parentId: root.id, title: 'To remove', body: 'body', typeId: 'builtin.result' }], sources })
    const danglingId = rejected.operations[0].id
    workspace.bindSession({ sessionId: 'dangling-session', nodeId: danglingId })
    const danglingRun = workspace.beginRun('dangling-session', { messageIds: ['private-message'] })!
    const dangling = workspace.propose(danglingRun, {
      operations: [{ kind: 'create', parentId: danglingId, title: 'Dangling', body: 'body', typeId: 'builtin.result' }],
      sources: [{ sessionId: 'dangling-session', messageIds: ['private-message'] }],
    })
    workspace.reject(rejected.id)
    const expectedRevision = workspace.project().revision
    workspace.close()

    const start = async (directory: string) => {
      let handlers: Record<string, (input: unknown) => Promise<unknown>> | undefined
      const events: { name: string; data: unknown; location: string }[] = []
      const context = {
        location: { directory }, options: {},
        session: { hook: async () => {} },
        tool: { transform: async (fn: (editor: { add: () => void }) => void) => fn({ add: () => {} }) },
        rpc: { register: async (definition: { id: string }, registered: typeof handlers) => {
          assert.ok(definition.id === NativeReviewRpc.id || definition.id === TreeRpc.id)
          if (definition.id === NativeReviewRpc.id) handlers = registered
          return { events: { emit: async (name: string, data: unknown) => { events.push({ name, data, location: directory }) } } }
        } },
      }
      const close = await plugin.setup(context as unknown as Parameters<typeof plugin.setup>[0])
      if (close) cleanup.push(close)
      assert(handlers)
      return { handlers, events }
    }
    const a = await start(dirs[0]), b = await start(dirs[1])
    const nonce = '0123456789abcdef'.repeat(4)
    for (const invalid of ['a'.repeat(63), 'a'.repeat(65), 'A'.repeat(64), 'g'.repeat(64), 'a'.repeat(63) + '\n']) {
      await assert.rejects(a.handlers.challenge({ nonce: invalid }), /Ungültiger Prüfwert/)
    }
    assert.deepEqual(a.events, [])
    assert.deepEqual(await a.handlers.challenge({ nonce }), {})
    assert.deepEqual(a.events, [{ name: 'confirmed', data: { nonce }, location: dirs[0] }])
    assert.deepEqual(b.events, [])
    const mapWithoutBinding = { revision: expectedRevision, treeId: root.id, nodes: [
      { id: root.id, parentId: null, title: 'Current title', status: root.status, provisional: false },
      { id: proposal.operations[0].id, parentId: root.id, title: 'Pending', status: 'vorgeschlagen', provisional: true },
    ], proposals: [
      { id: proposal.id, anchorId: root.id, status: 'open', provisional: false, affectedIds: [proposal.operations[0].id, root.id], anchorUnavailable: false },
      { id: conflicted.id, anchorId: root.id, status: 'conflict', provisional: false, affectedIds: [root.id], anchorUnavailable: false },
      { id: dangling.id, anchorId: danglingId, status: 'open', provisional: true, affectedIds: [dangling.operations[0].id, danglingId], anchorUnavailable: true },
    ], binding: null }
    assert.deepEqual(await a.handlers.map({ sessionId: 'private-session' }), { ...mapWithoutBinding, binding: { nodeId: root.id } })
    assert.deepEqual(await a.handlers.map({ sessionId: 'dangling-session' }), { ...mapWithoutBinding, binding: { nodeId: danglingId } })
    for (const sessionId of ['unbound', null]) assert.deepEqual(await a.handlers.map({ sessionId }), mapWithoutBinding)
    for (const sessionId of [undefined, '', 'x'.repeat(513), 'a\nb', 1]) await assert.rejects(a.handlers.map({ sessionId }), /Ungültige Session-ID/)
    assert.deepEqual(await b.handlers.map({ sessionId: 'private-session' }), { revision: 0, treeId: null, nodes: [], proposals: [], binding: null })

    const before = openWorkspace(dirs[0])
    const databaseSnapshot = () => {
      const db = new Database(before.path, { readonly: true })
      try { return { records: db.query('SELECT * FROM records ORDER BY kind, id').all(), receipts: db.query('SELECT * FROM receipts ORDER BY kind, id').all(), meta: db.query('SELECT * FROM meta').all() } }
      finally { db.close() }
    }
    const foreign = before.preview(proposal.id)
    const initial = before.project()
    const initialRows = databaseSnapshot()
    await assert.rejects(a.handlers.accept({ treeId: root.id, previewId: foreign.id }), /native Vorschau/)
    await assert.rejects(a.handlers.preview({ treeId: 'wrong', proposalId: proposal.id }), /Baum/)
    assert.deepEqual(before.project(), initial)
    assert.deepEqual(databaseSnapshot(), initialRows)
    const blocked = await a.handlers.preview({ treeId: root.id, proposalId: dangling.id }) as { status: string; preview: null; reason: string }
    assert.equal(blocked.status, 'blocked')
    assert.equal(blocked.preview, null)
    assert.ok(blocked.reason)
    const previewEnvelope = await a.handlers.preview({ treeId: root.id, proposalId: proposal.id }) as { status: string; reason: null; preview: { id: string; changes: { before: unknown; after: { title: string; body: string; typeLabel: string; parentTitle: string } }[] } }
    assert.equal(previewEnvelope.status, 'ready')
    assert.equal(previewEnvelope.reason, null)
    const preview = previewEnvelope.preview
    assert.equal(preview.changes[0].before, null)
    assert.equal(preview.changes[0].after.title, 'Pending')
    assert.equal(preview.changes[0].after.body, 'private pending body')
    assert.ok(preview.changes[0].after.typeLabel)
    assert.equal(preview.changes[0].after.parentTitle, 'Current title')
    assert.doesNotMatch(JSON.stringify(preview), /private-session|private-message|"base"|"sources"/)
    await assert.rejects(a.handlers.accept({ treeId: 'wrong', previewId: preview.id }), /native Vorschau/)
    await assert.rejects(b.handlers.accept({ treeId: root.id, previewId: preview.id }), /native Vorschau/)
    const sameDirectoryOtherInstance = await start(dirs[0])
    await assert.rejects(sameDirectoryOtherInstance.handlers.accept({ treeId: root.id, previewId: preview.id }), /native Vorschau/)
    assert.deepEqual(before.project(), initial)
    const accepted = await a.handlers.accept({ treeId: root.id, previewId: preview.id }) as { status: string }
    assert.equal(accepted.status, 'accepted')
    const afterAccept = before.project()
    const afterAcceptRows = databaseSnapshot()
    assert.deepEqual(await a.handlers.accept({ treeId: root.id, previewId: preview.id }), accepted)
    assert.deepEqual(databaseSnapshot(), afterAcceptRows)
    assert.deepEqual(before.project(), afterAccept)
    assert.equal(afterAccept.nodes.find(node => node.id === root.id)?.title, 'Current title')
    assert.equal(afterAccept.nodes.find(node => node.id === proposal.operations[0].id)?.title, 'Pending')

    const stale = await a.handlers.preview({ treeId: root.id, proposalId: conflicted.id }) as { preview: { id: string } }
    before.saveEdit(root.id, { title: 'Changed again', body: 'private root body' })
    const conflict = await a.handlers.accept({ treeId: root.id, previewId: stale.preview.id }) as { status: string; conflicts: unknown[]; nextPreview: { id: string; changes: { before: { title: string }; after: { title: string } }[] }; blocked: null }
    assert.equal(conflict.status, 'conflict')
    assert.ok(conflict.conflicts.length)
    assert.equal(conflict.nextPreview.changes[0].before.title, 'Changed again')
    assert.equal(conflict.nextPreview.changes[0].after.title, 'Other title')
    assert.equal(before.project().nodes.find(node => node.id === root.id)?.title, 'Changed again')
    const conflictState = before.project()
    const conflictRows = databaseSnapshot()
    assert.deepEqual(await a.handlers.accept({ treeId: root.id, previewId: stale.preview.id }), conflict)
    assert.deepEqual(databaseSnapshot(), conflictRows)
    assert.deepEqual(before.project(), conflictState)
    assert.equal((await a.handlers.accept({ treeId: root.id, previewId: conflict.nextPreview.id }) as { status: string }).status, 'accepted')
    assert.equal(before.project().nodes.find(node => node.id === root.id)?.title, 'Other title')

    const fresh = () => before.beginRun('private-session', { messageIds: ['private-message'] })!
    const create = before.propose(fresh(), { operations: [{ kind: 'create', parentId: root.id, title: 'Branch', body: 'branch body', typeId: 'builtin.result' }], sources })
    before.accept(before.preview(create.id).id)
    const branchId = create.operations[0].id
    const child = before.propose(fresh(), { operations: [{ kind: 'create', parentId: branchId, title: 'Child', body: 'child body', typeId: 'builtin.question' }], sources })
    before.accept(before.preview(child.id).id)
    const childId = child.operations[0].id
    before.bindSession({ sessionId: 'branch-session', nodeId: childId })
    const dependent = before.propose(fresh(), { operations: [{ kind: 'create', parentId: childId, title: 'Dependent', body: '', typeId: 'builtin.result' }], sources })
    const prune = before.propose(fresh(), { operations: [{ kind: 'prune', id: branchId }], sources })
    const pruneResponse = await a.handlers.preview({ treeId: root.id, proposalId: prune.id }) as { preview: { id: string; changes: { id: string; before: { title: string; body: string; parentTitle: string }; after: null }[]; impacts: { children: string[]; provisionalNodes: string[]; sourceCount: number; sessions: string[]; proposals: string[] }[] } }
    assert.equal(pruneResponse.preview.changes.find(c => c.id === childId)?.before.parentTitle, 'Branch')
    assert.equal(pruneResponse.preview.changes.find(c => c.id === childId)?.before.body, 'child body')
    assert.ok(pruneResponse.preview.changes.every(c => c.after === null))
    assert.deepEqual(pruneResponse.preview.impacts[0].children, [childId])
    assert.deepEqual(pruneResponse.preview.impacts[0].provisionalNodes, [dependent.operations[0].id])
    assert.equal(pruneResponse.preview.impacts[0].sourceCount, 2)
    assert.deepEqual(pruneResponse.preview.impacts[0].sessions, ['branch-session'])
    assert.deepEqual(pruneResponse.preview.impacts[0].proposals, [dependent.id])
    before.reject(dependent.id)
    const concurrent = before.propose(fresh(), { operations: [{ kind: 'prune', id: branchId }], sources })
    assert.equal(before.accept(before.preview(concurrent.id).id).status, 'accepted')
    const blockedConflict = await a.handlers.accept({ treeId: root.id, previewId: pruneResponse.preview.id }) as { status: string; nextPreview: null; blocked: string; conflicts: unknown[] }
    assert.equal(blockedConflict.status, 'conflict')
    assert.equal(blockedConflict.nextPreview, null)
    assert.ok(blockedConflict.blocked)
    assert.ok(blockedConflict.conflicts.length)
    assert.ok(!before.project().nodes.some(node => node.id === branchId || node.id === childId))
    const transient = before.propose(fresh(), { operations: [{ kind: 'create', parentId: root.id, title: 'Transient', body: 'transient body', typeId: 'builtin.result' }], sources })
    const revised = before.revise(transient.id, [transient.operations[0], { kind: 'prune', id: transient.operations[0].id }])
    const invisible = await a.handlers.preview({ treeId: root.id, proposalId: revised.id }) as { status: string; preview: null; reason: string }
    assert.equal(invisible.status, 'blocked')
    assert.equal(invisible.preview, null)
    assert.match(invisible.reason, /vollständig angezeigt/)
    before.close()

    const withType = openWorkspace(dirs[0], { definitions:{ types:[{id:'custom.removed',name:'Entfallen'}] } })
    let missingType
    try {
      const run = withType.beginRun('private-session', { messageIds:['private-message'] })!
      missingType = withType.propose(run, { operations:[{kind:'create',parentId:root.id,title:'Fehlender Typ',body:'Text',typeId:'custom.removed'}], sources })
    } finally { withType.close() }
    const unavailable = await a.handlers.preview({treeId:root.id, proposalId:missingType.id}) as {status:string;reason:string;preview:{id:string;changes:{after:{status:string}}[]}}
    assert.equal(unavailable.status, 'blocked')
    assert.match(unavailable.reason, /Typdefinition fehlt/)
    assert.equal(unavailable.preview.changes[0].after.status, 'geprüft')
    await assert.rejects(a.handlers.accept({treeId:root.id,previewId:unavailable.preview.id}), /Keine native Vorschau/)
  } finally {
    for (const close of cleanup.reverse()) await close()
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
  }
})
