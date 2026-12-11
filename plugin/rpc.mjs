import { Rpc } from '@opencode/plugin'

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
