import { Rpc } from '@opencode/plugin'
import type { openWorkspace } from '../core/workspace.ts'
import type { OperationInput } from '../core/types.ts'

type Workspace = ReturnType<typeof openWorkspace>
type Result<K extends keyof Workspace> = Workspace[K] extends (...args: never[]) => unknown ? Awaited<ReturnType<Workspace[K]>> : never

// The JSON string inside the RPC envelope carries one of these action-specific payloads.
export interface TreeActions {
  project: { input: Record<string, never>; result: Result<'project'> }
  root: { input: Parameters<Workspace['createRoot']>[0]; result: Result<'createRoot'> }
  bind: { input: Parameters<Workspace['bindSession']>[0]; result: Result<'bindSession'> }
  sessions: { input: { nodeId?: string }; result: Result<'sessions'> }
  preset: { input: { sessionId: string; presetId: string }; result: null }
  preview: { input: { proposalId: string }; result: Result<'preview'> }
  accept: { input: { previewId: string }; result: Result<'accept'> }
  reject: { input: { proposalId: string }; result: null }
  revise: { input: { proposalId: string; operations: OperationInput[] }; result: Result<'revise'> }
  consolidate: { input: { proposalIds: string[]; operations: OperationInput[] }; result: Result<'consolidate'> }
  edit: { input: { nodeId: string; fields: Parameters<Workspace['saveEdit']>[1] }; result: Result<'saveEdit'> }
  undo: { input: { acceptanceId: string }; result: Result<'undo'> }
  exportPreview: { input: { nodeIds: string[]; sessionId: string }; result: Result<'exportPreview'> }
  export: { input: { previewId: string; sessionId: string }; result: Result<'exportMarkdown'> }
}
export type TreeAction = keyof TreeActions
export type TreeInput<A extends TreeAction> = TreeActions[A]['input']
export type TreeResult<A extends TreeAction> = TreeActions[A]['result']
export type TreeCall = { [A in TreeAction]: [action: A, data: TreeInput<A>] }[TreeAction]
export type TreeInvoke = <A extends TreeCall>(...args: A) => Promise<TreeResult<A[0]>>

// A deliberately small transport: all operations remain explicitly invoked by the TUI.
export const TreeRpc = Rpc.define({
  id: 'session-tree',
  methods: {
    invoke: {
      input: { type: 'object', properties: { action: { type: 'string' }, data: { type: 'string' } }, required: ['action', 'data'], additionalProperties: false },
      output: { type: 'object', properties: { data: { type: 'string' } }, required: ['data'], additionalProperties: false },
    },
  },
  events: {},
})
