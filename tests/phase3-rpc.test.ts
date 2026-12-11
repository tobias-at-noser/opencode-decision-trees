import { test } from 'bun:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { openWorkspace } from '../core/workspace.ts'
import { PilotRpc, TreeRpc } from '../plugin/rpc.ts'
import plugin from '../plugin/server.ts'

test('pilot protocol restricts its schemas and preserves nonce constraints', () => {
  assert.equal(PilotRpc.id, 'session-tree-pilot')
  assert.notEqual(PilotRpc.id as string, TreeRpc.id)
  assert.deepEqual(Object.keys(PilotRpc.methods), ['challenge', 'projection'])
  const input = PilotRpc.methods.challenge.input
  assert.deepEqual(input, PilotRpc.events.confirmed.schema)
  assert.equal(input.additionalProperties, false)
  assert.deepEqual(input.required, ['nonce'])
  const schema = input.properties.nonce
  const valid = (nonce: string) => nonce.length >= schema.minLength && nonce.length <= schema.maxLength && new RegExp(schema.pattern).test(nonce)
  assert(valid('a0'.repeat(32)))
  for (const nonce of ['a'.repeat(63), 'a'.repeat(65), 'A'.repeat(64), 'g'.repeat(64), 'a'.repeat(64) + '\n']) assert(!valid(nonce))
  assert.equal(PilotRpc.methods.projection.output.additionalProperties, false)
  assert.equal(PilotRpc.methods.projection.output.properties.nodes.items.additionalProperties, false)
})

test('pilot uses the setup workspace and emits only the challenge nonce', async () => {
  const dirs = [mkdtempSync(join(process.env.SESSION_TREE_TEST_PARENT ?? tmpdir(), 'pilot-a-')), mkdtempSync(join(process.env.SESSION_TREE_TEST_PARENT ?? tmpdir(), 'pilot-b-'))]
  const cleanup: (() => Promise<void> | void)[] = []
  try {
    const workspace = openWorkspace(dirs[0])
    const root = workspace.createRoot({ title: 'Root', body: 'private root body' })
    workspace.bindSession({ sessionId: 'private-session', nodeId: root.id })
    const run = workspace.beginRun('private-session', { messageIds: ['private-message'] })!
    const proposal = workspace.propose(run, { operations: [{ kind: 'create', parentId: root.id, title: 'Pending', body: 'private pending body', typeId: 'builtin.result' }], sources: [{ sessionId: 'private-session', messageIds: ['private-message'] }] })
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
          if (definition.id === PilotRpc.id) handlers = registered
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
    assert.deepEqual(await a.handlers.challenge({ nonce }), {})
    assert.deepEqual(a.events, [{ name: 'confirmed', data: { nonce }, location: dirs[0] }])
    assert.deepEqual(b.events, [])
    const projection = await a.handlers.projection({})
    assert.deepEqual(projection, { revision: expectedRevision, nodes: [
      { id: root.id, parentId: null, title: 'Root', status: root.status, provisional: false },
      { id: proposal.operations[0].id, parentId: root.id, title: 'Pending', status: 'vorgeschlagen', provisional: true },
    ] })
    assert.deepEqual(await b.handlers.projection({}), { revision: 0, nodes: [] })
  } finally {
    for (const close of cleanup.reverse()) await close()
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
  }
})
