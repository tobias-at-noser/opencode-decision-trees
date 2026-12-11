import { test } from 'bun:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { openWorkspace } from '../core/workspace.ts'
import type { OperationInput } from '../core/types.ts'

type Workspace = ReturnType<typeof openWorkspace>
type Run = NonNullable<ReturnType<Workspace['beginRun']>>

const source = (sessionId: string) => [{ sessionId, messageIds: ['prompt-1'] }]
const begin = (w: Workspace, sessionId: string) => w.beginRun(sessionId, { messageIds: source(sessionId)[0].messageIds })!
const create = (parentId: string, title: string, typeId = 'builtin.result') => ({ kind: 'create' as const, parentId, title, typeId, body: `${title} Inhalt` })
const edit = (n: { id: string; title: string; typeId: string | null }, body: string) => ({ kind: 'edit' as const, id: n.id, title: n.title, typeId: n.typeId, body })
const propose = (w: Workspace, run: Run, ...operations: OperationInput[]) => w.propose(run, { operations, sources: source(run.sessionId) })
const accept = (w: Workspace, proposal: { id: string }) => {
  const result = w.accept(w.preview(proposal.id).id)
  assert.equal(result.status, 'accepted')
  return result
}
const custom = {
  types: [{ id: 'local.finding', name: 'Befund' }, { id: 'builtin.result', name: 'Kollision', source: 'a' }, { id: 'dupe', name: 'A', source: 'a' }, { id: 'dupe', name: 'B', source: 'b' }],
  presets: [{ id: 'local.focus', name: 'Fokus', questions: ['Was sagt die Stichprobe?'] }],
}

test('derselbe Testbaum: Wiederanlauf, Grenzen, Prüfung, Struktur, Definitionen und Export', async () => {
  const dir = mkdtempSync(join(process.env.SESSION_TREE_TEST_PARENT ?? tmpdir(), 'workflow-'))
  let w = openWorkspace(dir, { definitions: custom })
  const restart = (definitions?: typeof custom) => { w.close(); w = openWorkspace(dir, { definitions }) }
  const projection = () => {
    const p = w.project()
    assert.deepEqual(w.project(), p)
    return p
  }
  const node = (id: string) => projection().nodes.find((n) => n.id === id)
  try {
    const root = w.createRoot({ title: 'Testuntersuchung', body: 'Beschriebene Wurzel' })
    assert.equal(w.definitions().issues.length, 3)
    assert(!w.definitions().types.some((t) => t.id === 'dupe'))
    w.bindSession({ sessionId: 'alpha', nodeId: root.id })
    const initial = begin(w, 'alpha')
    assert.equal(initial.preset.id, 'builtin.general')
    const first = propose(w, initial, create(root.id, 'Stichprobe', 'local.finding'), create(root.id, 'Alternative'), create(root.id, 'Unbeteiligt'))
    const [branch, alt, other] = first.operations
    assert.equal(initial.read(branch.id), null)
    assert.equal(projection().provisionalNodes.length, 3)
    const beforeRestart = projection()
    restart(custom)
    assert.deepEqual(projection(), beforeRestart)
    accept(w, first)
    const projectedBytes = readFileSync(w.path)
    assert.equal(node(root.id)!.status, 'offen')
    assert.equal(node(branch.id)!.status, 'geprüft')
    assert(readFileSync(w.path).equals(projectedBytes))

    w.bindSession({ sessionId: 'beta', nodeId: branch.id, presetId: 'local.focus' })
    w.bindSession({ sessionId: 'gamma', nodeId: branch.id })
    assert.deepEqual(w.sessions(branch.id).map((s) => s.sessionId), ['beta', 'gamma'])
    const scoped = begin(w, 'beta')
    assert.deepEqual(scoped.anchorPath.map((n) => n.id), [root.id, branch.id])
    assert.equal(scoped.read(root.id), null)
    assert.equal(scoped.read(alt.id), null)
    assert.throws(() => propose(w, scoped, create(root.id, 'verboten')), /Startteilbaum/)
    assert.throws(() => propose(w, scoped, { ...create(branch.id, 'verboten'), path: '/tmp' } as OperationInput), /Pflichtfelder/)
    assert.throws(() => w.propose(scoped, { operations: [{ kind: ['edit'], id: branch.id, title: 'Kein gültiger Edit', body: '', typeId: 'builtin.result' }], sources: source('beta') }), /Pflichtfelder/)
    assert.throws(() => w.propose(scoped, { operations: [create(branch.id, 'verboten')], sources: source('gamma') }), /Quellen/)
    assert.throws(() => w.propose(scoped, { operations: [create(branch.id, 'verboten')], sources: [{ sessionId: 'beta', messageIds: ['erfunden'] }] }), /Quellen/)
    assert.throws(() => propose(w, scoped, create(branch.id, 'verboten', 'missing')), /Typdefinition/)
    const firstChild = propose(w, scoped, create(branch.id, 'Kind'))
    const [child] = firstChild.operations
    w.bindSession({ sessionId: 'child-run', nodeId: child.id })
    const childRun = begin(w, 'child-run')
    const dependent = propose(w, childRun, create(child.id, 'Vorläufiges Enkelkind'))
    const revisedChild = w.revise(firstChild.id, [{ ...child, title: 'Kind (geändert)' }])
    assert.equal(w.beginRun('child-run')!.anchorId, child.id)
    assert.equal(w.beginRun('child-run')!.read(child.id)!.title, 'Kind (geändert)')
    w.reject(revisedChild.id)
    assert.equal(node(branch.id)!.status, 'geprüft')
    assert.equal(projection().proposals.find((p) => p.id === dependent.id)!.provisional, true)
    assert.throws(() => w.beginRun('child-run'), /Anker fehlt/)
    assert.throws(() => propose(w, childRun, create(child.id, 'Später')), /Anker fehlt/)
    assert.equal(w.sessions(child.id).length, 1)

    const a = propose(w, scoped, edit(node(branch.id)!, 'Alternative A'))
    const b = propose(w, begin(w, 'gamma'), edit(node(branch.id)!, 'Alternative B'))
    const revised = w.revise(a.id, [edit(node(branch.id)!, 'Änderung A')])
    const merged = w.consolidate([revised.id, b.id], [edit(node(branch.id)!, 'Verdichtet')])
    assert.deepEqual(merged.derivedFrom, [revised.id, b.id])
    assert.deepEqual(merged.sources.map((s) => s.sessionId), ['beta', 'gamma'])
    assert.equal(node(branch.id)!.body, 'Stichprobe Inhalt')
    accept(w, merged)
    assert.equal(node(branch.id)!.body, 'Verdichtet')
    assert.equal(w.saveEdit(branch.id, { title: 'Stichprobe', body: 'Verdichtet' }).status, 'geprüft')
    w.saveEdit(branch.id, { title: 'Stichprobe', body: 'Manuell geöffnet' })
    assert.equal(node(branch.id)!.status, 'offen')
    assert.equal(scoped.read(branch.id)!.body, 'Stichprobe Inhalt')
    assert.equal(w.beginRun('beta')!.read(branch.id)!.body, 'Manuell geöffnet')

    const makeChild = propose(w, begin(w, 'beta'), create(branch.id, 'Kind angenommen'))
    accept(w, makeChild)
    const moving = makeChild.operations[0].id
    w.bindSession({ sessionId: 'move-run', nodeId: moving })
    const r = () => begin(w, 'alpha')
    const move = (parentId: string) => accept(w, propose(w, r(), { kind: 'move', id: moving, parentId }))
    const combined = propose(w, r(), edit(node(moving)!, 'Befund Kind'), edit(node(branch.id)!, 'Befund Stichprobe'))
    const original = w.preview(combined.id)
    const oldBranch = begin(w, 'beta')
    move(alt.id)
    assert.deepEqual(w.beginRun('move-run')!.anchorPath.map((n) => n.id), [root.id, alt.id, moving])
    assert.equal(oldBranch.read(moving)!.title, 'Kind angenommen')
    assert.throws(() => propose(w, oldBranch, edit(node(moving)!, 'Nicht mehr im Teilbaum')), /Startteilbaum/)
    const beforeConflict = projection().nodes
    const conflict = w.accept(original.id)
    assert.equal(conflict.status, 'conflict')
    assert(conflict.conflicts.some((c) => c.nodeId === moving && c.kind === 'edgeRevision'))
    assert.deepEqual(w.accept(original.id), conflict)
    assert.deepEqual(projection().nodes, beforeConflict)
    assert.equal(projection().proposals.find((p) => p.id === combined.id)!.status, 'conflict')
    move(branch.id)
    const again = w.accept(conflict.nextPreview!.id)
    assert.equal(again.status, 'conflict')
    w.saveEdit(other.id, { title: 'Unbeteiligt', body: 'Separat' })
    const resumedPreview = w.preview(combined.id)
    assert.deepEqual(resumedPreview.base, again.nextPreview!.base)
    const final = w.accept(resumedPreview.id)
    assert.equal(final.status, 'accepted')
    assert.equal(node(branch.id)!.status, 'geprüft')
    assert.equal(node(moving)!.body, 'Befund Kind')
    assert.deepEqual(w.accept(resumedPreview.id), final)
    w.saveEdit(moving, { title: 'Kind angenommen', body: 'Neuer Stand' })
    assert.equal(w.undo(final.id).status, 'conflict')
    assert.throws(() => propose(w, r(), { kind: 'move', id: branch.id, parentId: moving }), /Zyklus/)

    const pruning = propose(w, r(), { kind: 'prune', id: branch.id })
    const prunePreview = w.preview(pruning.id)
    assert.deepEqual(prunePreview.impacts[0].children, [moving])
    assert(prunePreview.impacts[0].sources.length > 0)
    assert.deepEqual(prunePreview.impacts[0].exportSelection, [branch.id, moving])
    w.bindSession({ sessionId: 'neu-nach-vorschau', nodeId: moving })
    const late = propose(w, begin(w, 'neu-nach-vorschau'), create(moving, 'Noch nicht geprüft'))
    w.bindSession({ sessionId: 'am-vorläufigen-anker', nodeId: late.operations[0].id })
    const pruneConflict = w.accept(prunePreview.id)
    assert.equal(pruneConflict.status, 'conflict')
    assert(pruneConflict.conflicts.some((c) => c.kind === 'pruneImpact' && (c.actual as { proposals: string[] }).proposals.includes(late.id)))
    assert(pruneConflict.nextPreview!.impacts[0].sessions.includes('am-vorläufigen-anker'))
    assert(node(branch.id))
    const pruned = w.accept(pruneConflict.nextPreview!.id)
    assert.equal(pruned.status, 'accepted')
    assert.equal(node(branch.id), undefined)
    assert.throws(() => w.beginRun('move-run'), /Anker fehlt/)
    assert.equal(w.undo(pruned.id).status, 'undone')
    assert.equal(node(moving)!.body, 'Neuer Stand')
    assert.equal(w.beginRun('move-run')!.anchorId, moving)

    const unavailableType = propose(w, r(), create(root.id, 'Nicht ohne Typ', 'local.finding'))
    const revision = projection().revision
    restart()
    assert.equal(projection().revision, revision)
    assert.equal(node(branch.id)!.missingType, true)
    assert.equal(node(branch.id)!.status, 'geprüft')
    assert.equal(projection().sessions.find((s) => s.sessionId === 'beta')!.missingPreset, true)
    assert.throws(() => w.selectPreset('beta', 'local.focus'), /Preset.*fehlt/)
    assert.equal(w.beginRun('beta')!.preset.id, 'local.focus')
    assert.throws(() => w.accept(w.preview(unavailableType.id).id), /Typdefinition fehlt/)
    const revisedUnavailableType = w.revise(unavailableType.id, [{ ...unavailableType.operations[0], body: 'Noch bearbeitbar' }])
    assert.throws(() => w.accept(w.preview(revisedUnavailableType.id).id), /Typdefinition fehlt/)
    assert.equal(node(branch.id)!.typeId, 'local.finding')
    const preserving = propose(w, begin(w, 'beta'), edit(node(branch.id)!, '<script> & ```'))
    accept(w, preserving)
    const output = await w.exportPreview([branch.id, moving], 'alpha', async (sessionId) => sessionId === 'gamma' ? null : ['prompt-1', 'prompt-2'])
    assert.match(output.markdown, /ursprünglichen Nachrichten/)
    assert.match(output.markdown, /nicht mehr verfügbar/)
    assert.match(output.markdown, /````text\n<script> & ```\n````/)
    assert.throws(() => w.exportMarkdown(output.id, 'beta'), /Ziel|Session/)
    const frozenRevision = projection().revision
    restart(custom)
    assert.equal(projection().revision, frozenRevision)
    assert.equal(node(branch.id)!.missingType, false)
    w.selectPreset('beta', 'local.focus')
    restart({ ...custom, presets: [{ ...custom.presets[0], questions: ['Neue Frage'] }] })
    assert.deepEqual(w.beginRun('beta')!.preset.questions, custom.presets[0].questions)
    w.selectPreset('beta', 'local.focus')
    assert.deepEqual(w.beginRun('beta')!.preset.questions, ['Neue Frage'])
    assert.equal(projection().revision, frozenRevision)
    accept(w, revisedUnavailableType)
    w.saveEdit(branch.id, { title: 'Stichprobe', body: 'Nicht Teil des alten Exports' })
    assert.equal(w.exportMarkdown(output.id, 'alpha')!.markdown, output.markdown)
    assert.equal(w.exportMarkdown(output.id, 'alpha'), null)
  } finally { w.close(); rmSync(dir, { recursive: true, force: true }) }
})
