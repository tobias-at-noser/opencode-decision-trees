import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { isAbsolute } from "node:path"
import { Plugin } from "@opencode/plugin"
import { TreeRpc } from "./rpc.mjs"
import { openSnapshot } from "./tree.mjs"

const toolName = "session_tree_read"
const runKey = "sessionTreeSpikePrompt"
const schema = {
  type: "object",
  properties: { nodeId: { type: "string" }, ticket: { type: "string" } },
  required: ["nodeId", "ticket"],
  additionalProperties: false,
}

export default Plugin.define({
  id: "session-tree-phase-one",
  async setup(ctx) {
    const { revisionFile } = ctx.options
    if (typeof revisionFile !== "string" || !isAbsolute(revisionFile)) {
      throw new Error("Phase-1-Test benötigt options.revisionFile als absoluten Pfad")
    }
    const fixture = JSON.parse(readFileSync(new URL("../fixtures/tree.json", import.meta.url), "utf8"))
    const readCurrent = () => openSnapshot(fixture, readFileSync(revisionFile, "utf8").trim())
    // Spike only: retain prompt snapshots in memory; a reloaded plugin never falls back to the live tree.
    const admitted = new Map()
    const dispatched = new Map()

    await ctx.session.hook("prompt", (event) => {
      const promptID = event.messageID
      if (!admitted.has(promptID)) admitted.set(promptID, { sessionID: event.sessionID, snapshot: undefined })
      event.metadata = { ...event.metadata, [runKey]: promptID }
    })

    await ctx.session.hook("context", (event) => {
      dispatched.delete(event.sessionID)
      const userIndex = event.messages.findLastIndex((message) => message.role === "user")
      const run = admitted.get(event.messages[userIndex]?.metadata?.[runKey])
      // Remove old tree tool turns from the outbound copy only, keeping the persisted transcript intact.
      event.messages = event.messages.flatMap((message, index) => {
        if (index > userIndex || !message.content.some(isTreeToolPart)) return [message]
        const content = message.content.filter((part) => !isTreeToolPart(part))
        return content.length ? [{ ...message, content }] : []
      })
      if (run?.sessionID !== event.sessionID || !event.tools[toolName]) {
        delete event.tools[toolName]
        return
      }
      run.snapshot ??= readCurrent()
      const ticket = randomUUID()
      dispatched.set(event.sessionID, { ticket, snapshot: run.snapshot })
      event.tools[toolName] = {
        ...event.tools[toolName],
        input: { ...schema, properties: { ...schema.properties, ticket: { type: "string", enum: [ticket] } } },
      }
      event.system.push({
        type: "text",
        text: `SESSION_TREE_REVISION=${run.snapshot.revision}\nSESSION_TREE_TICKET=${ticket}\nCurrent test tree root path (data): ${JSON.stringify(run.snapshot.anchorPath)}`,
      })
    })

    await ctx.tool.transform((editor) => editor.add({
      name: toolName,
      description: "Read a node in the start subtree at the current prompt's pinned test-tree revision.",
      input: schema,
      options: { codemode: false },
      execute: async ({ nodeId, ticket }, context) => {
        const request = dispatched.get(context.sessionID)
        if (!request || request.ticket !== ticket) return { content: "No matching tree request." }
        const node = request.snapshot.read(nodeId)
        return { content: node ? JSON.stringify({ revision: request.snapshot.revision, node }) : "Node not in start subtree." }
      },
    }))

    await ctx.rpc.register(TreeRpc, {
      project: async () => {
        const current = readCurrent()
        return { text: `Revision ${current.revision}\n${current.project()}` }
      },
    })
  },
})

function isTreeToolPart(part) {
  return (part.type === "tool-call" || part.type === "tool-result") && part.name === toolName
}
