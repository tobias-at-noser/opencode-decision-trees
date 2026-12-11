import { check, text } from './definitions.mjs'

export function pathTo(nodes, id) {
  const path = []
  const seen = new Set()
  while (id !== null) {
    const node = nodes.get(id)
    check(node && !seen.has(id), 'Anker fehlt oder Struktur enthält einen Zyklus.')
    seen.add(id); path.unshift(node); id = node.parentId
  }
  return path
}

const fields = {
  create: ['parentId', 'title', 'body', 'typeId'],
  edit: ['id', 'title', 'body', 'typeId'],
  move: ['id', 'parentId'],
  prune: ['id'],
}

export function normalize(operations, id, previous = []) {
  check(Array.isArray(operations) && operations.length > 0 && operations.length <= 100, '1–100 strukturierte Operationen erwartet.')
  const createIds = new Set(previous.filter((op) => op.kind === 'create').map((op) => op.id))
  return operations.map((op) => {
    const keys = op && Object.hasOwn(fields, op.kind) && fields[op.kind]
    const retainedId = op?.kind === 'create' && Object.hasOwn(op, 'id')
    check(keys && (!retainedId || createIds.delete(op.id)) && Object.keys(op).length === keys.length + 1 + Number(retainedId) && keys.every((key) => Object.hasOwn(op, key) && (key === 'body' ? typeof op[key] === 'string' : text(op[key]) || (key === 'typeId' && op.kind === 'edit' && op[key] === null))), 'Ungültige Operation oder Pflichtfelder.')
    return { ...op, ...(op.kind === 'create' && !retainedId ? { id: id() } : {}) }
  })
}

export function planChanges(nodes, operations, anchorId, types, { allowRemovedTypes = false } = {}) {
  const next = new Map(nodes)
  const before = new Map()
  const base = new Map()
  const children = (map, id) => [...map.values()].filter((node) => node.parentId === id)
  const depend = (kind, id) => base.set(`${kind}:${id}`, revisionOf(nodes, kind, id))
  const scoped = (id) => {
    const path = pathTo(next, id)
    const i = path.findIndex((node) => node.id === anchorId)
    check(i >= 0, 'Ziel ausserhalb des Startteilbaums.')
    for (const node of path.slice(i)) depend('edgeRevision', node.id)
    return next.get(id)
  }
  const put = (id, node) => {
    if (!before.has(id)) before.set(id, nodes.get(id) ?? null)
    if (node) next.set(id, node)
    else next.delete(id)
  }
  const impacts = []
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
    } else {
      check(node.parentId !== null, 'Die Wurzel kann nicht ausgeblendet werden.')
      scoped(node.parentId)
      const removed = [node]
      for (let i = 0; i < removed.length; i++) {
        const item = removed[i]
        depend('revision', item.id); depend('edgeRevision', item.id); depend('children', item.id)
        removed.push(...children(next, item.id)); put(item.id, null)
      }
      impacts.push({ nodeId: op.id, children: removed.slice(1).map((item) => item.id), sources: removed.flatMap((item) => item.sources ?? []), exportSelection: removed.map((item) => item.id) })
    }
  }
  return { base: Object.fromEntries(base), impacts, changes: [...before].map(([id, previous]) => ({ id, before: previous, after: next.get(id) ?? null })) }
}

export function conflictsFor(nodes, base) {
  return Object.entries(base).flatMap(([key, expected]) => {
    const separator = key.indexOf(':')
    const kind = key.slice(0, separator); const nodeId = key.slice(separator + 1)
    const actual = revisionOf(nodes, kind, nodeId)
    return JSON.stringify(actual) === JSON.stringify(expected) ? [] : [{ nodeId, kind, expected, actual }]
  })
}

export function revisionOf(nodes, kind, id) {
  return kind === 'children' ? [...nodes.values()].filter((n) => n.parentId === id).map((n) => [n.id, n.edgeRevision]).sort() : nodes.get(id)?.[kind] ?? null
}
