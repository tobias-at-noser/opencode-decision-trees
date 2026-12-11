import { Rpc } from "@opencode/plugin"

export const TreeRpc = Rpc.define({
  id: "session-tree-spike",
  methods: {
    project: {
      input: { type: "object", additionalProperties: false },
      output: { type: "object", properties: { text: { type: "string" } }, required: ["text"], additionalProperties: false },
    },
  },
  events: {},
})
