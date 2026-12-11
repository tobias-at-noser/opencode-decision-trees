import { Plugin } from "@opencode/plugin/tui"
import { TreeRpc } from "./rpc.mjs"

export default Plugin.define({
  id: "session-tree-phase-one.tui",
  setup(context) {
    context.keymap.layer(() => ({
      mode: "global",
      commands: [{
        id: "session-tree-spike.project",
        title: "Testbaum anzeigen",
        palette: true,
        slash: { name: "testbaum" },
        run: async () => {
          try {
            const tree = await context.client.rpc(TreeRpc).project({})
            await context.ui.dialog.alert({ title: "Testbaum · schreibgeschützt", message: tree.text })
          } catch {
            await context.ui.dialog.alert({ title: "Testbaum", message: "Der Kernstand konnte nicht gelesen werden." })
          }
        },
      }],
    }))
  },
})
