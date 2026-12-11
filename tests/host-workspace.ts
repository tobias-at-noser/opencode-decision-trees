// Fixture setup/mutation in a separate Bun process, against the host's real SQLite workspace.
import assert from 'node:assert/strict'
import { openWorkspace } from '../core/workspace.ts'
const [directory, action, ...args] = process.argv.slice(2)
const w = openWorkspace(directory)
try {
  let result
  if (action === 'setup' || action === 'seed-child') {
    const root = action === 'setup' ? w.createRoot({ title: 'Host root', body: 'Root description' }) : w.project().nodes.find(n => n.parentId === null)
    assert.ok(root, 'missing root for host fixture')
    w.bindSession({ sessionId: 'setup', nodeId: root.id })
    const run = w.beginRun('setup', { messageIds: ['synthetic-setup'] })
    assert.ok(run)
    const proposal = w.propose(run, { operations: [{ kind: 'create', parentId: root.id, title: 'Sample', body: 'ALPHA', typeId: 'builtin.result' }], sources: [{ sessionId: 'setup', messageIds: ['synthetic-setup'] }] })
    const nodeId = proposal.operations[0].id
    w.accept(w.preview(proposal.id).id)
    result = { rootId: root.id, nodeId }
  } else if (action === 'bind') result = w.bindSession({ sessionId: args[0], nodeId: args[1] })
  else if (action === 'invalid-anchor') {
    const run = w.beginRun('setup', { messageIds: ['synthetic-setup'] })
    assert.ok(run)
    const proposal = w.propose(run, { operations: [{ kind: 'create', parentId: args[1], title: 'Temporary', body: 'Temporary', typeId: 'builtin.result' }], sources: [{ sessionId: 'setup', messageIds: ['synthetic-setup'] }] })
    w.bindSession({ sessionId: args[0], nodeId: proposal.operations[0].id })
    w.reject(proposal.id)
  }
  else if (action === 'edit') result = w.saveEdit(args[0], { title: 'Sample', body: 'BETA', typeId: 'builtin.result' })
  else if (action === 'edit-root') result = w.saveEdit(args[0], { title: 'Host root', body: 'Root description (parallel)' })
  else if (action === 'project') result = w.project()
  else throw Error('unknown action')
  console.log(JSON.stringify(result ?? null))
} finally { w.close() }
