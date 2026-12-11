export interface Source { sessionId: string; messageIds: string[] }
export interface TreeNode {
  id: string
  parentId: string | null
  title: string
  body: string
  typeId: string | null
  status: string
  sources?: Source[]
  revision?: number
  edgeRevision?: number
  removed?: boolean
  provisional?: boolean
  proposalId?: string
}
export type Operation =
  | { kind: 'create'; id: string; parentId: string; title: string; body: string; typeId: string }
  | { kind: 'edit'; id: string; title: string; body: string; typeId: string | null; parentId?: never }
  | { kind: 'move'; id: string; parentId: string; typeId?: never }
  | { kind: 'prune'; id: string; parentId?: never; typeId?: never }
export type OperationInput = Omit<Extract<Operation, { kind: 'create' }>, 'id'> | Operation
export type RevisionValue = number | null | (string | number | undefined)[][]
export type Base = Record<string, RevisionValue>
export interface Change { id: string; before: TreeNode | null; after: TreeNode | null }
export interface Impact {
  nodeId: string; children: string[]; sources: Source[]; exportSelection: string[]
  provisionalNodes: string[]; sessions: string[]; proposals: string[]; preparedExports: string[]
}
export interface Plan { base: Base; impacts: Omit<Impact, 'provisionalNodes' | 'sessions' | 'proposals' | 'preparedExports'>[]; changes: Change[] }
export interface Conflict { kind: string; nodeId?: string; proposalId?: string; expected?: unknown; actual?: unknown }
export interface Proposal {
  id: string; anchorId: string; provisional: boolean; sessionId: string; presetId: string
  runRevision: number; revision: number; status: string; operations: Operation[]; sources: Source[]
  base: Base; rebasedBase?: Base; derivedFrom: string[]; conflicts?: Conflict[]
  acceptanceId?: string; supersededBy?: string
}
export interface Preview extends Omit<Plan, 'impacts'> { id: string; proposalId: string; proposalRevision: number; impacts: Impact[] }
export interface Preset { id: string; name: string; questions: string[] }
export interface TypeDefinition { id: string; name: string; description?: string }
export interface Binding { id: string; nodeId: string; presetId: string; preset: Preset }
export interface ExportPreview { id: string; sessionId: string; markdown: string; nodeIds: string[] }
export interface AcceptanceResult { status: 'accepted'; id: string; proposalId: string; revision: number }
export interface ConflictResult { status: 'conflict'; proposalId: string; conflicts: Conflict[]; nextPreview: Preview | null; blocked: string | null }
export interface UndoResult { status: 'undone'; revision: number; acceptanceId: string }
export interface Acceptance { id: string; result: AcceptanceResult | ConflictResult; previous?: Pick<Change, 'id' | 'before'>[]; undoBase?: Base; tombstones?: string[]; undo?: UndoResult }
export interface Records {
  node: TreeNode; proposal: Proposal; session: Binding; preview: Preview; acceptance: Acceptance
  exportPreview: ExportPreview; export: { id: string; sessionId: string }
}
