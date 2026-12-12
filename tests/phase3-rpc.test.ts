import { test } from 'bun:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { openWorkspace } from '../core/workspace.ts'
import { NativeMapRpc, TreeRpc } from '../plugin/rpc.ts'
import plugin from '../plugin/server.ts'

test('the tree map protocol exposes only challenge and map with strict schemas', () => {
  assert.equal(NativeMapRpc.id, 'session-tree-native-map')
  assert.notEqual(NativeMapRpc.id as string, TreeRpc.id)
  assert.deepEqual(Object.keys(NativeMapRpc.methods), ['challenge', 'map'])
  const input = NativeMapRpc.methods.challenge.input
  assert.deepEqual(input, NativeMapRpc.events.confirmed.schema)
  assert.equal(input.additionalProperties, false)
  assert.deepEqual(input.required, ['nonce'])
  assert.deepEqual(input.properties.nonce, { type: 'string', minLength: 64, maxLength: 64 })
  assert.equal(NativeMapRpc.methods.map.output.additionalProperties, false)
  assert.equal(NativeMapRpc.methods.map.output.properties.nodes.items.additionalProperties, false)
  assert.deepEqual(NativeMapRpc.methods.map.input.required, ['sessionId'])
  assert.equal(NativeMapRpc.methods.map.input.additionalProperties, false)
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
          assert.ok(definition.id === NativeMapRpc.id || definition.id === TreeRpc.id)
          if (definition.id === NativeMapRpc.id) handlers = registered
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
    const mapWithoutBinding = { revision: expectedRevision, nodes: [
      { id: root.id, parentId: null, title: 'Current title', status: root.status, provisional: false },
      { id: proposal.operations[0].id, parentId: root.id, title: 'Pending', status: 'vorgeschlagen', provisional: true },
    ], proposals: [
      { id: proposal.id, anchorId: root.id, status: 'open', provisional: false },
      { id: conflicted.id, anchorId: root.id, status: 'conflict', provisional: false },
      { id: dangling.id, anchorId: danglingId, status: 'open', provisional: true },
    ], binding: null }
    assert.deepEqual(await a.handlers.map({ sessionId: 'private-session' }), { ...mapWithoutBinding, binding: { nodeId: root.id } })
    assert.deepEqual(await a.handlers.map({ sessionId: 'dangling-session' }), { ...mapWithoutBinding, binding: { nodeId: danglingId } })
    for (const sessionId of ['unbound', null]) assert.deepEqual(await a.handlers.map({ sessionId }), mapWithoutBinding)
    for (const sessionId of [undefined, '', 'x'.repeat(513), 'a\nb', 1]) await assert.rejects(a.handlers.map({ sessionId }), /Ungültige Session-ID/)
    assert.deepEqual(await b.handlers.map({ sessionId: 'private-session' }), { revision: 0, nodes: [], proposals: [], binding: null })
  } finally {
    for (const close of cleanup.reverse()) await close()
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
  }
})
