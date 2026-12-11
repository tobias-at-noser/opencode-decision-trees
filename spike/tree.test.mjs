import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { openSnapshot } from "./plugin/tree.mjs"

const loadFixture = () => JSON.parse(readFileSync(new URL("./fixtures/tree.json", import.meta.url), "utf8"))

test("initial path has no lazy descendant; reads are bound to the start subtree", () => {
  const tree = openSnapshot(loadFixture(), "A")
  assert.deepEqual(tree.anchorPath.map(({ id }) => id), ["root", "anchor"])
  assert.match(tree.read("sample").description, /ALPHA/)
  assert.equal(tree.read("sibling"), undefined)
  assert.equal(tree.read("root"), undefined)
  assert.equal(tree.read("missing"), undefined)
})

test("snapshots never read changed source data; projection shows current status and nesting", () => {
  const fixture = loadFixture()
  const a = openSnapshot(fixture, "A")
  const b = openSnapshot(fixture, "B")
  fixture.revisions.A.find(({ id }) => id === "sample").description = "overwritten"
  fixture.anchorId = "sibling"
  assert.match(a.read("sample").description, /ALPHA/)
  assert.match(b.read("sample").description, /BETA/)
  assert.match(a.project(), /^    Stichprobe \[offen\]$/m)
  assert.match(b.project(), /^    Stichprobe \[geprüft\]$/m)
  assert.equal(Object.isFrozen(a.read("sample")), true)
  assert.throws(() => openSnapshot(fixture, "unknown"), /Unbekannte Testrevision/)
})
