import { check, text } from './definitions.ts'
import type { Base, Conflict, Operation, Plan, RevisionValue, TreeNode, TypeDefinition } from './types.ts'

export function pathTo(nodes: Map<string, TreeNode>, id: string | null): TreeNode[] {
  const path: TreeNode[] = []
  const seen = new Set<string>()
  while (id !== null) {
    const node = nodes.get(id)
    check(node && !seen.has(id), 'Anker fehlt oder Struktur enthält einen Zyklus.')
    seen.add(id); path.unshift(node); id = node.parentId
  }
  return path
}

const fields: Record<string, string[]> = {
  create: ['parentId', 'title', 'body', 'typeId'],
  edit: ['id', 'title', 'body', 'typeId'],
  move: ['id', 'parentId'],
  prune: ['id'],
}

export function normalize(operations: unknown, id: () => string, previous: Operation[] = []): Operation[] {
  check(Array.isArray(operations) && operations.length > 0 && operations.length <= 100, '1–100 strukturierte Operationen erwartet.')
  const createIds = new Set(previous.filter((op) => op.kind === 'create').map((op) => op.id))
  return operations.map((raw: unknown) => {
    const op = raw as Record<string, unknown>
    const keys = op && typeof op.kind === 'string' && Object.hasOwn(fields, op.kind) && fields[op.kind]
    const retainedId = op?.kind === 'create' && Object.hasOwn(op, 'id')
    check(keys && (!retainedId || createIds.delete(op.id as string)) && Object.keys(op).length === keys.length + 1 + Number(retainedId) && keys.every((key) => Object.hasOwn(op, key) && (key === 'body' ? typeof op[key] === 'string' : text(op[key]) || (key === 'typeId' && op.kind === 'edit' && op[key] === null))), 'Ungültige Operation oder Pflichtfelder.')
    return { ...op, ...(op.kind === 'create' && !retainedId ? { id: id() } : {}) } as Operation
  })
}

export function planChanges(nodes: Map<string, TreeNode>, operations: Operation[], anchorId: string, types: Map<string, TypeDefinition>, { allowRemovedTypes = false } = {}): Plan {
  const next = new Map(nodes)
  const before = new Map<string, TreeNode | null>()
  const base = new Map<string, RevisionValue>()
  const children = (map: Map<string, TreeNode>, id: string) => [...map.values()].filter((node) => node.parentId === id)
  const depend = (kind: string, id: string) => base.set(`${kind}:${id}`, revisionOf(nodes, kind, id))
  const scoped = (id: string) => {
    const path = pathTo(next, id)
    const i = path.findIndex((node) => node.id === anchorId)
    check(i >= 0, 'Ziel ausserhalb des Startteilbaums.')
    for (const node of path.slice(i)) depend('edgeRevision', node.id)
    return path[path.length - 1]
  }
  const put = (id: string, node: TreeNode | null) => {
    if (!before.has(id)) before.set(id, nodes.get(id) ?? null)
    if (node) next.set(id, node)
    else next.delete(id)
  }
  const impacts: Plan['impacts'] = []
  for (const op of operations) {
    if (op.kind === 'create') {
      scoped(op.parentId); depend('revision', op.id)
      check(!next.has(op.id), 'Knoten-ID existiert bereits.')
      check(allowRemovedTypes || types.has(op.typeId), 'Typdefinition fehlt; Typ korrigieren oder wiederherstellen.')
      put(op.id, { id: op.id, parentId: op.parentId, title: op.title, body: op.body, typeId: op.typeId, status: 'geprüft', sources: [] })
      continue
    }
    const node = scoped(op.id)
    depend('revision', op.id)
    if (op.kind === 'edit') {
      check(node.parentId === null ? op.typeId === null : op.typeId !== null && (allowRemovedTypes || op.typeId === node.typeId || types.has(op.typeId)), 'Ungültige oder fehlende Typdefinition; Typ korrigieren oder wiederherstellen.')
      check(node.parentId !== null || text(op.body), 'Die Wurzel benötigt eine Beschreibung.')
      put(op.id, { ...node, title: op.title, body: op.body, typeId: op.typeId, status: 'geprüft' })
    } else if (op.kind === 'move') {
      check(node.parentId !== null, 'Die Wurzel kann nicht verschoben werden.')
      scoped(node.parentId); scoped(op.parentId)
      check(!pathTo(next, op.parentId).some((item) => item.id === op.id), 'Zyklus durch Verschieben.')
      put(op.id, { ...node, parentId: op.parentId, status: 'geprüft' })
    } else if (op.kind === 'prune') {
      check(node.parentId !== null, 'Die Wurzel kann nicht ausgeblendet werden.')
      scoped(node.parentId)
      const removed = [node]
      for (let i = 0; i < removed.length; i++) {
        const item = removed[i]
        depend('revision', item.id); depend('edgeRevision', item.id); depend('children', item.id)
        removed.push(...children(next, item.id)); put(item.id, null)
      }
      impacts.push({ nodeId: op.id, children: removed.slice(1).map((item) => item.id), sources: removed.flatMap((item) => item.sources ?? []), exportSelection: removed.map((item) => item.id) })
    } else throw new Error('Ungültige Operation oder Pflichtfelder.')
  }
  return { base: Object.fromEntries(base), impacts, changes: [...before].map(([id, previous]) => ({ id, before: previous, after: next.get(id) ?? null })) }
}

export function conflictsFor(nodes: Map<string, TreeNode>, base: Base): Conflict[] {
  return Object.entries(base).flatMap(([key, expected]) => {
    const separator = key.indexOf(':')
    const kind = key.slice(0, separator); const nodeId = key.slice(separator + 1)
    const actual = revisionOf(nodes, kind, nodeId)
    return JSON.stringify(actual) === JSON.stringify(expected) ? [] : [{ nodeId, kind, expected, actual }]
  })
}

export function revisionOf(nodes: Map<string, TreeNode>, kind: string, id: string): RevisionValue {
  return kind === 'children' ? [...nodes.values()].filter((n) => n.parentId === id).map((n) => [n.id, n.edgeRevision]).sort() : (nodes.get(id) as unknown as Record<string, RevisionValue> | undefined)?.[kind] ?? null
}
