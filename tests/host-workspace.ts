// Fixture setup/mutation in a separate Bun process, against the host's real SQLite workspace.
import assert from 'node:assert/strict'
import { Database } from 'bun:sqlite'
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
  } else if (action === 'review-fixture') {
    const sources = [{ sessionId: 'setup', messageIds: ['synthetic-setup'] }]
    const propose = (sessionId: string, parentId: string, titles: string[]) => {
      const run = w.beginRun(sessionId, { messageIds: ['synthetic-setup'] })
      assert.ok(run)
      return w.propose(run, { operations: titles.map(title => ({ kind: 'create', parentId, title, body: 'fixture', typeId: 'builtin.result' })), sources: [{ sessionId, messageIds: ['synthetic-setup'] }] })
    }
    const accept = (proposalId: string) => assert.equal(w.accept(w.preview(proposalId).id).status, 'accepted')
    const parents = propose('setup', args[0], ['Pfad\tA', 'Pfad B', 'Nur angenommen', 'Nur abgelehnt'])
    accept(parents.id)
    const [a, b, acceptedAnchor, rejectedAnchor] = parents.operations.map(op => op.id)
    // Build identical leaf titles under distinct ancestors in one accepted proposal.
    const run = w.beginRun('setup', { messageIds: ['synthetic-setup'] })
    assert.ok(run)
    const duplicate = w.propose(run, { operations: [a, b].map(parentId => ({ kind: 'create', parentId, title: 'Gleich', body: 'fixture', typeId: 'builtin.result' })), sources })
    accept(duplicate.id)
    const [leafA, leafB] = duplicate.operations.map(op => op.id)
    for (const [sessionId, nodeId] of [['review-a', leafA], ['review-b', leafB], ['review-accepted', acceptedAnchor], ['review-rejected', rejectedAnchor]]) w.bindSession({ sessionId, nodeId })
    const first = propose('review-a', leafA, ['Änderung A'])
    const second = propose('review-b', leafB, ['Änderung B'])
    const closed = propose('review-accepted', acceptedAnchor, ['Angenommen'])
    accept(closed.id)
    const rejected = propose('review-rejected', rejectedAnchor, ['Abgelehnt'])
    w.reject(rejected.id)
    result = { first: first.id, second: second.id, accepted: closed.id, rejected: rejected.id }
  } else if (action === 'snapshot') {
    // project() excludes previews and receipts, so compare every persisted row.
    const db = new Database(w.path, { readonly: true, strict: true })
    try {
      result = {
        meta: db.query('SELECT * FROM meta ORDER BY key').all(),
        records: db.query('SELECT * FROM records ORDER BY kind, id').all(),
        receipts: db.query('SELECT * FROM receipts ORDER BY kind, id').all(),
      }
    } finally { db.close() }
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
  else if (action === 'preview') result = w.preview(args[0])
  else if (action === 'native-proxy') {
    const run = w.beginRun('setup', { messageIds: ['synthetic-setup'] })
    assert.ok(run)
    result = w.propose(run, { operations: [{ kind: 'create', parentId: args[0], title: 'Proxy review fixture', body: 'proxy fixture body', typeId: 'builtin.result' }], sources: [{ sessionId: 'setup', messageIds: ['synthetic-setup'] }] })
  }
  else if (action === 'native-conflict') {
    const run = w.beginRun('setup', { messageIds: ['synthetic-setup'] })
    assert.ok(run)
    result = w.propose(run, { operations: [{ kind: 'edit', id: args[0], title: 'Reviewed child', body: 'reviewed body', typeId: 'builtin.result' }], sources: [{ sessionId: 'setup', messageIds: ['synthetic-setup'] }] })
  }
  else if (action === 'native-edit') result = w.saveEdit(args[0], { title: 'Concurrent child', body: 'concurrent body', typeId: 'builtin.result' })
  else if (action === 'project') result = w.project()
  else throw Error('unknown action')
  console.log(JSON.stringify(result ?? null))
} finally { w.close() }
