import { existsSync, writeFileSync } from 'node:fs'
import { openWorkspace } from '../core/workspace.mjs'

const [directory, previewId, marker, gate] = process.argv.slice(2)
const w = openWorkspace(directory)
if (gate) {
  writeFileSync(`${gate}.ready`, '')
  while (!existsSync(gate)) await Bun.sleep(10)
}
const result = w.accept(previewId)
if (marker) {
  // Commit is already durable, but no acceptance response is sent yet.
  writeFileSync(marker, 'committed')
  setInterval(() => {}, 1000)
} else {
  w.close()
  console.log(JSON.stringify(result))
}
