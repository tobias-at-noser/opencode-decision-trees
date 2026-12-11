export function openSnapshot(fixture, revision) {
  if (!Object.hasOwn(fixture.revisions, revision)) throw new Error(`Unbekannte Testrevision: ${revision}`)
  const { rootId, anchorId } = fixture
  const source = fixture.revisions[revision]
  const nodes = new Map(source.map((node) => [node.id, Object.freeze({ ...node })]))
  if (nodes.size !== source.length) throw new Error("Doppelte Knoten-ID im Testbaum")
  const pathTo = (id) => {
    const path = []
    const seen = new Set()
    while (id !== null) {
      const node = nodes.get(id)
      if (!node || seen.has(id)) throw new Error("Ungültiger Pfad im Testbaum")
      seen.add(id)
      path.unshift(node)
      id = node.parentId
    }
    if (path[0]?.id !== rootId) throw new Error("Pfad liegt ausserhalb des Testbaums")
    return path
  }
  const anchorPath = Object.freeze(pathTo(anchorId))
  const children = new Map()
  for (const node of nodes.values()) {
    pathTo(node.id)
    const rows = children.get(node.parentId) ?? []
    rows.push(node)
    children.set(node.parentId, rows)
  }
  return Object.freeze({
    revision,
    anchorPath,
    read(id) {
      if (!nodes.has(id) || !pathTo(id).some((node) => node.id === anchorId)) return undefined
      return nodes.get(id)
    },
    project() {
      const lines = []
      const visit = (node, depth) => {
        lines.push(`${"  ".repeat(depth)}${node.title} [${node.status}]`)
        for (const child of children.get(node.id) ?? []) visit(child, depth + 1)
      }
      visit(nodes.get(rootId), 0)
      return lines.join("\n")
    },
  })
}
