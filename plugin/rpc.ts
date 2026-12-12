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

// OpenCode 2.5.1 rejects JSON Schema `pattern` in plugin RPC schemas.
const nonce = { type: 'string', minLength: 64, maxLength: 64 } as const
const empty = { type: 'object', properties: {}, required: [], additionalProperties: false } as const
const confirmation = { type: 'object', properties: { nonce }, required: ['nonce'], additionalProperties: false } as const
const mapNode = {
  type: 'object',
  properties: { id: { type: 'string' }, parentId: { type: ['string', 'null'] }, title: { type: 'string' }, status: { type: 'string' }, provisional: { type: 'boolean' } },
  required: ['id', 'parentId', 'title', 'status', 'provisional'],
  additionalProperties: false,
} as const
const stringSchema = { type: 'string' } as const
const nullableString = { type: ['string', 'null'] } as const
const ids = { type: 'array', items: stringSchema } as const
const reviewNode = {
  type: ['object', 'null'], properties: { id: stringSchema, title: stringSchema, body: stringSchema, status: stringSchema, typeId: nullableString, typeLabel: nullableString, parentId: nullableString, parentTitle: nullableString },
  required: ['id', 'title', 'body', 'status', 'typeId', 'typeLabel', 'parentId', 'parentTitle'], additionalProperties: false,
} as const
const change = { type: 'object', properties: { id: stringSchema, before: reviewNode, after: reviewNode }, required: ['id', 'before', 'after'], additionalProperties: false } as const
const impact = {
  type: 'object', properties: { nodeId: stringSchema, children: ids, provisionalNodes: ids, sourceCount: { type: 'number' }, sessions: ids, proposals: ids, preparedExports: ids },
  required: ['nodeId', 'children', 'provisionalNodes', 'sourceCount', 'sessions', 'proposals', 'preparedExports'], additionalProperties: false,
} as const
const reviewProperties = { id: stringSchema, proposalId: stringSchema, changes: { type: 'array', items: change }, impacts: { type: 'array', items: impact } } as const
const reviewRequired = ['id', 'proposalId', 'changes', 'impacts'] as const
const nullableReview = { type: ['object', 'null'], properties: reviewProperties, required: reviewRequired, additionalProperties: false } as const
const previewOutput = { type: 'object', properties: { status: { type: 'string', enum: ['ready', 'blocked'] }, preview: nullableReview, reason: nullableString }, required: ['status', 'preview', 'reason'], additionalProperties: false } as const
const conflict = { type: 'object', properties: { kind: stringSchema, nodeId: nullableString, proposalId: nullableString }, required: ['kind', 'nodeId', 'proposalId'], additionalProperties: false } as const
const reviewInput = (key: 'proposalId' | 'previewId') => ({ type: 'object', properties: { treeId: { type: 'string', minLength: 1 }, [key]: { type: 'string', minLength: 1 } }, required: ['treeId', key], additionalProperties: false } as const)

// Native review protocol, separate from the TUI's unchanged action transport.
export const NativeReviewRpc = Rpc.define({
  id: 'sessionbaum-native-review',
  methods: {
    challenge: { input: confirmation, output: empty },
    map: {
      input: {
        type: 'object', properties: { sessionId: { type: ['string', 'null'], minLength: 1, maxLength: 512 } },
        required: ['sessionId'], additionalProperties: false,
      },
      output: {
        type: 'object',
        properties: {
          revision: { type: 'number' },
          treeId: nullableString,
          nodes: { type: 'array', items: mapNode },
          proposals: { type: 'array', items: {
            type: 'object',
            properties: { id: { type: 'string' }, anchorId: { type: 'string' }, status: { type: 'string', enum: ['open', 'conflict'] }, provisional: { type: 'boolean' }, affectedIds: ids, anchorUnavailable: { type: 'boolean' } },
            required: ['id', 'anchorId', 'status', 'provisional', 'affectedIds', 'anchorUnavailable'], additionalProperties: false,
          } },
          binding: {
            type: ['object', 'null'], properties: { nodeId: { type: 'string' } }, required: ['nodeId'], additionalProperties: false,
          },
        },
        required: ['revision', 'treeId', 'nodes', 'proposals', 'binding'], additionalProperties: false,
      },
    },
    preview: { input: reviewInput('proposalId'), output: previewOutput },
    accept: {
      input: reviewInput('previewId'), output: {
        type: 'object', properties: {
          status: { type: 'string', enum: ['accepted', 'conflict'] }, proposalId: stringSchema, revision: { type: ['number', 'null'] },
          conflicts: { type: 'array', items: conflict }, nextPreview: nullableReview, blocked: nullableString,
        }, required: ['status', 'proposalId', 'revision', 'conflicts', 'nextPreview', 'blocked'], additionalProperties: false,
      },
    },
  },
  events: { confirmed: { schema: confirmation } },
})
