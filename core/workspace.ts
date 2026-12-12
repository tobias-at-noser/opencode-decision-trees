import { randomUUID } from 'node:crypto'
import { openStorage } from './storage.ts'
import { check, resolveDefinitions, text } from './definitions.ts'
import { conflictsFor, normalize, pathTo, planChanges, revisionOf } from './changes.ts'
import { markdownExport, sourceHint } from './export.ts'
import type { DefinitionInput } from './definitions.ts'
import type { Binding, Change, Impact, Operation, Preset, Proposal, Source, TreeNode } from './types.ts'

export interface RunProposal { id: string; status: string; operations: Operation[]; sources: Source[] }
export type RunNode = TreeNode & { missingType: boolean; children: string[]; proposals: RunProposal[] }
export interface WorkspaceRun {
  sessionId: string; anchorId: string; revision: number; preset: Preset
  anchorPath: ((TreeNode & { missingType: boolean }) | RunNode)[]
  read: (nodeId: string) => RunNode | null
}
interface PinnedRun { view: Map<string, TreeNode>; anchorId: string; sessionId: string; presetId: string; revision: number; messageIds?: string[] }

const id = randomUUID
const general = 'builtin.general'
const open = (proposal: Proposal | null): proposal is Proposal => ['open', 'conflict'].includes(proposal?.status ?? '')
const active = (rows: TreeNode[]) => new Map(rows.filter((node) => !node.removed).map((node) => [node.id, node]))

export function openWorkspace(directory: string, { definitions }: { definitions?: DefinitionInput } = {}) {
  const defs = resolveDefinitions(definitions)
  const db = openStorage(directory)
  // A model can only propose through the adapter's in-process run handle;
  // revision numbers and IDs in an input cannot select historical snapshots.
  const runs = new WeakMap<WorkspaceRun, PinnedRun>()
  const nodes = () => active(db.list('node'))
  const proposals = () => db.list('proposal')
  const candidates = (accepted: Map<string, TreeNode>, pending: Proposal[]) => {
    const result = new Map(accepted)
    const creates = pending.filter(open).flatMap((p) => p.operations.filter((op) => op.kind === 'create').map((op) => ({ ...op, proposalId: p.id, provisional: true, status: 'vorgeschlagen', revision: p.revision, edgeRevision: p.revision })))
    let size
    do {
      size = result.size
      for (const n of creates) if (!result.has(n.id) && result.has(n.parentId)) result.set(n.id, n)
    } while (size !== result.size)
    return result
  }
  const nodeView = (node: TreeNode) => ({ ...node, missingType: node.typeId !== null && !defs.types.has(node.typeId) })
  const preset = (id: string) => {
    const value = defs.presets.get(id)
    check(value, `Preset ${id} fehlt; ausdrücklich ein verfügbares Preset wählen.`)
    return structuredClone(value)
  }
  const getOpen = (id: string) => {
    const p = db.get('proposal', id)
    check(open(p), 'Vorschlag nicht offen.')
    return p
  }
  const makePlan = (view: Map<string, TreeNode>, p: Proposal) => planChanges(view, p.operations, p.anchorId, defs.types)
  const referencesTo = (selection: string[], proposalId: string) => {
    const removed = new Set(selection)
    const pending = proposals().filter((other) => other.id !== proposalId && open(other))
    const proposedNodes = pending.flatMap((p) => p.operations.filter((op) => op.kind === 'create'))
    let size
    do {
      size = removed.size
      for (const op of proposedNodes) if (removed.has(op.parentId)) removed.add(op.id)
    } while (size !== removed.size)
    return {
      provisionalNodes: [...removed].slice(selection.length),
      sessions: db.list('session').filter((b) => removed.has(b.nodeId)).map((b) => b.id),
      proposals: pending.filter((other) => removed.has(other.anchorId) || other.operations.some((op) => removed.has(op.id) || (op.parentId !== undefined && removed.has(op.parentId)))).map((other) => other.id),
      preparedExports: db.list('exportPreview').filter((e) => !db.get('export', e.id) && e.nodeIds.some((nodeId) => removed.has(nodeId))).map((e) => e.id),
    }
  }
  const writePreview = (p: Proposal, view: Map<string, TreeNode>, rebase = false) => {
    const plan = planChanges(view, p.operations, p.anchorId, defs.types, { allowRemovedTypes: true })
    for (const impact of plan.impacts) Object.assign(impact, referencesTo(impact.exportSelection, p.id))
    const originalBase = p.rebasedBase ?? p.base
    const preview = { ...plan, impacts: plan.impacts as Impact[], id: id(), proposalId: p.id, proposalRevision: p.revision, base: rebase ? plan.base : { ...plan.base, ...originalBase } }
    db.put('preview', preview)
    return preview
  }
  const putNode = (n: TreeNode, revision: number, previous: TreeNode | null) => {
    const edgeRevision = previous && previous.parentId === n.parentId ? previous.edgeRevision : revision
    db.put('node', { ...n, revision, edgeRevision, removed: false })
  }
  const apply = (changes: Change[], extraSources: Source[], revision: number) => changes.map(({ id, before, after }) => {
    const sources = [...new Map([...(after?.sources ?? []), ...extraSources].map((source) => [JSON.stringify(source), source])).values()]
    if (after) putNode({ ...after, sources }, revision, before)
    else db.put('node', { ...before!, id, removed: true, revision, edgeRevision: revision })
    return { id, before }
  })

  return {
    path: db.path,
    close: db.close,
    // Keep native review planning, tree identity and label snapshots in one transaction.
    reviewSnapshot<T>(fn: () => T): T { return db.write(fn) },
    definitions: () => ({ types: structuredClone([...defs.types.values()]), presets: structuredClone([...defs.presets.values()]), issues: structuredClone(defs.issues) }),
    createRoot({ title, body }: { title: string; body: string }) {
      check(text(title) && text(body), 'Wurzel benötigt Titel und Beschreibung.')
      return db.write(() => {
        check(nodes().size === 0, 'Wurzel existiert bereits.')
        const revision = db.tick()
        const node = { id: id(), parentId: null, title, body, typeId: null, status: 'offen', revision, edgeRevision: revision, sources: [] }
        db.put('node', node)
        return nodeView(node)
      })
    },
    project() {
      return db.read(() => {
        const accepted = nodes(); const pending = proposals(); const view = candidates(accepted, pending)
        return { revision: db.revision(), nodes: [...accepted.values()].map(nodeView), provisionalNodes: [...view.values()].filter((n) => n.provisional).map(nodeView), proposals: pending.map((p) => ({ ...p, provisional: p.provisional && !accepted.has(p.anchorId), anchorUnavailable: !view.has(p.anchorId), missingTypeIds: [...new Set(p.operations.filter((op) => op.typeId && !defs.types.has(op.typeId)).map((op) => op.typeId))] })), issues: structuredClone(defs.issues), sessions: db.list('session').map((b) => ({ ...bindingView(b), missingPreset: !defs.presets.has(b.presetId), anchorUnavailable: !view.has(b.nodeId) })) }
      })
    },
    bindSession({ sessionId, nodeId, presetId = general }: { sessionId: string; nodeId: string; presetId?: string }) {
      check(text(sessionId) && text(nodeId), 'Session- und Knoten-ID erforderlich.')
      const definition = preset(presetId)
      return db.write(() => {
        check(candidates(nodes(), proposals()).has(nodeId), 'Anker nicht verfügbar.')
        const existing = db.get('session', sessionId)
        check(!existing || existing.nodeId === nodeId, 'Session ist bereits an einen anderen Knoten gebunden.')
        const binding = { id: sessionId, nodeId, presetId, preset: definition }
        db.put('session', binding)
        return bindingView(binding)
      })
    },
    sessions(nodeId?: string) { return db.read(() => db.list('session').filter((b) => !nodeId || b.nodeId === nodeId).map(bindingView)) },
    selectPreset(sessionId: string, presetId: string) {
      const definition = preset(presetId)
      return db.write(() => {
        const binding = db.get('session', sessionId)
        check(binding && candidates(nodes(), proposals()).has(binding.nodeId), 'Anker nicht verfügbar.')
        db.put('session', { ...binding, presetId, preset: definition })
      })
    },
    beginRun(sessionId: string, { messageIds }: { messageIds?: string[] } = {}) {
      check(messageIds === undefined || validMessageIds(messageIds), 'Ungültiger OpenCode-Nachrichtenstand.')
      return db.read(() => {
        const binding = db.get('session', sessionId)
        if (!binding) return null
        const review = proposals().filter(open)
        const view = candidates(nodes(), review)
        const anchorId = binding.nodeId
        const anchorPath = pathTo(view, anchorId).map(nodeView)
        const canRead = (nodeId: string) => view.has(nodeId) && pathTo(view, nodeId).some((n) => n.id === anchorId)
        const forNode = (nodeId: string) => review.flatMap((p) => {
          const operations = p.operations.filter((op) => (op.kind === 'create' ? op.parentId : op.id) === nodeId && (!op.parentId || canRead(op.parentId)) && canRead(nodeId))
          return operations.length ? [{ id: p.id, status: `nicht angenommen (${p.status})`, operations, sources: p.sources }] : []
        })
        const revision = db.revision()
        const visible = (n: TreeNode) => ({ ...nodeView(n), children: [...view.values()].filter((child) => child.parentId === n.id && canRead(child.id)).map((child) => child.id), proposals: forNode(n.id) })
        const run: WorkspaceRun = { sessionId, anchorId, revision, preset: binding.preset, anchorPath: structuredClone(anchorPath.map((n, i) => i === anchorPath.length - 1 ? visible(n) : n)), read: (nodeId) => canRead(nodeId) ? structuredClone(visible(view.get(nodeId)!)) : null }
        runs.set(run, { view, anchorId, sessionId, presetId: binding.presetId, revision, messageIds: messageIds?.slice() })
        return run
      })
    },
    propose(run: WorkspaceRun, { operations, sources }: { operations: unknown; sources: unknown }) {
      const pinned = runs.get(run)
      check(pinned, 'Kein gültiger gebundener Lesestand.')
      check(validSources(sources, pinned), 'Ungültige Quellen des aktuellen OpenCode-Laufs.')
      const ops = normalize(operations, id)
      const original = planChanges(pinned.view, ops, pinned.anchorId, defs.types)
      return db.write(() => {
        const view = candidates(nodes(), proposals())
        planChanges(view, ops, pinned.anchorId, defs.types)
        const proposal = { id: id(), anchorId: pinned.anchorId, provisional: Boolean(view.get(pinned.anchorId)?.provisional), sessionId: pinned.sessionId, presetId: pinned.presetId, runRevision: pinned.revision, revision: db.tick(), status: 'open', operations: ops, sources, base: original.base, derivedFrom: [] }
        db.put('proposal', proposal)
        return proposal
      })
    },
    preview(proposalId: string) { return db.write(() => writePreview(getOpen(proposalId), nodes())) },
    checkAcceptancePlan(proposalId: string) { db.read(() => makePlan(nodes(), getOpen(proposalId))) },
    accept(previewId: string) {
      return db.write(() => {
        const receipt = db.get('acceptance', previewId)
        if (receipt) return receipt.result
        const preview = db.get('preview', previewId)
        check(preview, 'Keine ausdrückliche Annahmevorschau gefunden.')
        const p = getOpen(preview.proposalId)
        const view = nodes()
        const conflicts = conflictsFor(view, preview.base)
        if (p.revision !== preview.proposalRevision) conflicts.push({ kind: 'proposal', proposalId: p.id, expected: preview.proposalRevision, actual: p.revision })
        for (const { nodeId, exportSelection, provisionalNodes, sessions, proposals, preparedExports } of preview.impacts) {
          const expected = { provisionalNodes, sessions, proposals, preparedExports }
          const actual = referencesTo(exportSelection, p.id)
          if (JSON.stringify(actual) !== JSON.stringify(expected)) conflicts.push({ kind: 'pruneImpact', nodeId, expected, actual })
        }
        if (conflicts.length) {
          const updated = { ...p, conflicts, status: 'conflict', revision: db.tick() }
          let nextPreview = null; let blocked = null
          try { nextPreview = writePreview(updated, view, true) } catch (error) { if ((error as NodeJS.ErrnoException).code) throw error; blocked = (error as Error).message }
          db.put('proposal', { ...updated, rebasedBase: nextPreview?.base })
          const result = { status: 'conflict' as const, proposalId: p.id, conflicts, nextPreview, blocked }
          db.put('acceptance', { id: previewId, result })
          return result
        }
        const plan = makePlan(view, p)
        const revision = db.tick()
        const previous = apply(plan.changes, p.sources, revision)
        const current = nodes()
        const keys = new Set(Object.keys(plan.base))
        for (const { id, before, after } of plan.changes) {
          keys.add(`revision:${id}`); keys.add(`edgeRevision:${id}`)
          if (!before || !after || before.parentId !== after.parentId) keys.add(`children:${id}`)
        }
        const undoBase = Object.fromEntries([...keys].map((key) => {
          const i = key.indexOf(':')
          return [key, revisionOf(current, key.slice(0, i), key.slice(i + 1))]
        }))
        const result = { status: 'accepted' as const, id: previewId, proposalId: p.id, revision }
        db.put('proposal', { ...p, status: 'accepted', conflicts: [], revision, acceptanceId: previewId })
        db.put('acceptance', { id: previewId, result, previous, undoBase, tombstones: plan.changes.filter((c) => !c.after).map((c) => c.id) })
        return result
      })
    },
    reject(proposalId: string) {
      return db.write(() => {
        const p = getOpen(proposalId); db.put('proposal', { ...p, status: 'rejected', revision: db.tick() })
      })
    },
    revise(proposalId: string, operations: unknown) {
      return db.write(() => revise([getOpen(proposalId)], operations))
    },
    consolidate(proposalIds: string[], operations: unknown) {
      check(Array.isArray(proposalIds) && new Set(proposalIds).size === proposalIds.length && proposalIds.length >= 2, 'Mindestens zwei verschiedene Vorschläge erforderlich.')
      return db.write(() => revise(proposalIds.map(getOpen), operations))
    },
    undo(acceptanceId: string) {
      return db.write(() => {
        const record = db.get('acceptance', acceptanceId)
        check(record?.result.status === 'accepted', 'Annahme nicht gefunden.')
        if (record.undo) return record.undo
        const view = nodes(); const conflicts = conflictsFor(view, record.undoBase!)
        for (const nodeId of record.tombstones ?? []) {
          const actual = db.get('node', nodeId)?.revision
          if (actual !== record.result.revision) conflicts.push({ kind: 'tombstone', nodeId, expected: record.result.revision, actual })
        }
        if (conflicts.length) return { status: 'conflict', conflicts }
        const changes = record.previous!.map(({ id, before }) => ({ id, before: view.get(id) ?? null, after: before }))
        const result = new Map(view)
        for (const c of changes) if (c.after) result.set(c.id, c.after); else result.delete(c.id)
        try { for (const uid of result.keys()) pathTo(result, uid) }
        catch { return { status: 'conflict', conflicts: [{ kind: 'structure' }] } }
        const revision = db.tick()
        apply(changes, [], revision)
        const undo = { status: 'undone' as const, revision, acceptanceId }
        db.put('acceptance', { ...record, undo })
        return undo
      })
    },
    saveEdit(nodeId: string, fields: { title: string; body: string; typeId?: string | null; revision?: number }) {
      return db.write(() => {
        const n = nodes().get(nodeId)
        check(n && text(fields.title) && typeof fields.body === 'string', 'Knoten, Titel und Inhalt erforderlich.')
        check(fields.revision === undefined || fields.revision === n.revision, 'Knoten wurde zwischenzeitlich geändert.')
        const typeId = fields.typeId === undefined ? n.typeId : fields.typeId
        check(n.parentId === null ? typeId === null : typeId === n.typeId || defs.types.has(typeId as string), 'Ungültige oder fehlende Typdefinition.')
        check(n.parentId !== null || text(fields.body), 'Die Wurzel benötigt eine Beschreibung.')
        if (n.title === fields.title && n.body === fields.body && n.typeId === typeId) return nodeView(n)
        const node = { ...n, title: fields.title, body: fields.body, typeId, status: 'offen' }
        putNode(node, db.tick(), n)
        return nodeView(db.get('node', nodeId)!)
      })
    },
    async exportPreview(nodeIds: string[], sessionId: string, lookup: (sessionId: string) => Promise<string[] | null>) {
      check(Array.isArray(nodeIds) && nodeIds.length > 0 && text(sessionId), 'Auswahl und Zielsession erforderlich.')
      const selection = db.read(() => {
        const view = nodes()
        return [...new Set(nodeIds)].map((nodeId) => { const n = view.get(nodeId); check(n, 'Exportknoten nicht verfügbar.'); return n })
      })
      const references = new Map<string, string[] | null>()
      for (const source of selection.flatMap((n) => n.sources ?? [])) if (!references.has(source.sessionId)) references.set(source.sessionId, await lookup(source.sessionId))
      const payload = selection.map((n) => ({ title: n.title, body: n.body, notes: [...new Set(n.sources!.map((s) => sourceHint(s.messageIds, references.get(s.sessionId))).filter((note): note is string => Boolean(note)))] }))
      const preview = { id: id(), sessionId, markdown: markdownExport(payload), nodeIds: selection.map((n) => n.id) }
      db.write(() => db.put('exportPreview', preview))
      return preview
    },
    exportMarkdown(previewId: string, sessionId: string) {
      return db.write(() => {
        const preview = db.get('exportPreview', previewId)
        check(preview?.sessionId === sessionId, 'Exportvorschau gehört nicht zu dieser Session.')
        if (db.get('export', previewId)) return null
        db.put('export', { id: previewId, sessionId })
        return { sessionId, markdown: preview.markdown }
      })
    },
  }

  function revise(originals: Proposal[], operations: unknown) {
    const first = originals[0]
    check(originals.every((p) => p.anchorId === first.anchorId), 'Vorschläge müssen denselben Startanker haben.')
    const replaced = new Set(originals.map((p) => p.id))
    const view = candidates(nodes(), proposals().filter((p) => !replaced.has(p.id)))
    const ops = normalize(operations, id, originals.flatMap((p) => p.operations))
    const plan = planChanges(view, ops, first.anchorId, defs.types, { allowRemovedTypes: true })
    const revision = db.tick()
    const revised = { ...first, id: id(), revision, status: 'open', operations: ops, base: plan.base, rebasedBase: undefined, sources: originals.flatMap((p) => p.sources), derivedFrom: originals.map((p) => p.id), conflicts: [] }
    for (const p of originals) db.put('proposal', { ...p, status: 'superseded', revision, supersededBy: revised.id })
    db.put('proposal', revised)
    return revised
  }
}

const bindingView = (binding: Binding) => ({ sessionId: binding.id, nodeId: binding.nodeId, presetId: binding.presetId })
const validMessageIds = (ids: unknown): ids is string[] => Array.isArray(ids) && ids.length > 0 && ids.every(text) && new Set(ids).size === ids.length
const validSources = (sources: unknown, run: PinnedRun): sources is Source[] => {
  if (!Array.isArray(sources) || sources.length !== 1 || !run.messageIds) return false
  const [s] = sources as { sessionId?: unknown; messageIds?: unknown }[]
  const messageIds = run.messageIds
  return !!(s && Object.keys(s).length === 2 && s.sessionId === run.sessionId && validMessageIds(s.messageIds) && s.messageIds.length === messageIds.length && s.messageIds.every((id,i) => id === messageIds[i]))
}

export type Workspace = ReturnType<typeof openWorkspace>
export type WorkspaceProject = ReturnType<Workspace['project']>
