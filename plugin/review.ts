import type { Conflict, Preview, TreeNode } from '../core/types.ts'
import type { Workspace, WorkspaceProject } from '../core/workspace.ts'

export type ReviewPreview = ReturnType<typeof reviewPreview>

// Only reviewable tree fields cross the native boundary; sources and database
// revision bases are deliberately not part of this representation.
export function reviewPreview(preview: Preview, snapshot: WorkspaceProject, definitions: ReturnType<Workspace['definitions']>) {
  const before = new Map<string, TreeNode>(snapshot.nodes.map(node => [node.id, node]))
  const after = new Map(before)
  for (const change of preview.changes) {
    if (change.after) after.set(change.id, change.after)
    else after.delete(change.id)
  }
  const types = new Map(definitions.types.map(type => [type.id, type.name]))
  const select = (node: TreeNode | null, view: Map<string, TreeNode>) => node && ({
    id: node.id, title: node.title, body: node.body, status: node.status, typeId: node.typeId,
    typeLabel: node.typeId === null ? null : types.get(node.typeId) ?? null,
    parentId: node.parentId, parentTitle: node.parentId === null ? null : view.get(node.parentId)?.title ?? null,
  })
  return {
    id: preview.id, proposalId: preview.proposalId,
    changes: preview.changes.map(change => ({ id: change.id, before: select(change.before, before), after: select(change.after, after) })),
    impacts: preview.impacts.map(impact => ({
      nodeId: impact.nodeId, children: impact.children, provisionalNodes: impact.provisionalNodes,
      sourceCount: impact.sources.length, sessions: impact.sessions, proposals: impact.proposals, preparedExports: impact.preparedExports,
    })),
  }
}

export function reviewConflicts(conflicts: Conflict[]) {
  return conflicts.map(({ kind, nodeId, proposalId }) => ({ kind, nodeId: nodeId ?? null, proposalId: proposalId ?? null }))
}
