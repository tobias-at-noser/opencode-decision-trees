#!/usr/bin/env node
// Real OpenCode v2.5.1, isolated profile, normal TUI and loopback deterministic provider.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const cli = process.env.HOST_TEST_OPENCODE || 'opencode'
const bun = process.env.HOST_TEST_BUN || 'bun'
assert.equal(spawnSync(cli, ['--version'], { encoding: 'utf8' }).stdout.trim(), 'opencode v2.5.1')
const apiMode = process.argv.includes('--api')
const keep = process.argv.includes('--keep')
const tempParent = process.env.HOST_TEST_TMPDIR || tmpdir()
await mkdir(tempParent, { recursive: true })
const root = await mkdtemp(join(tempParent, 'opencode-host-phase2-'))
const workspace = join(root, 'workspace')
for (const d of ['workspace', 'home', 'config', 'data', 'cache', 'state', 'runtime']) await mkdir(join(root, d))
const env = { HOME: join(root, 'home'), XDG_CONFIG_HOME: join(root, 'config'), XDG_DATA_HOME: join(root, 'data'), XDG_CACHE_HOME: join(root, 'cache'), XDG_STATE_HOME: join(root, 'state'), XDG_RUNTIME_DIR: join(root, 'runtime'), PATH: process.env.PATH, TERM: 'xterm-256color', LANG: 'C.UTF-8', OPENCODE_DISABLE_FREE_MODELS: '1', NO_PROXY: '127.0.0.1,localhost' }
function core(action, ...args) {
  const result = spawnSync(bun, [join(here, 'host-workspace.mjs'), workspace, action, ...args], { encoding: 'utf8', env })
  assert.equal(result.status, 0, `core ${action}: ${result.stderr}`)
  return JSON.parse(result.stdout)
}
let fixture
const requests = []
let providerError, oldTicket
const systemText = body => body.messages.filter(m => m.role === 'system' || m.role === 'developer').map(m => typeof m.content === 'string' ? m.content : JSON.stringify(m.content)).join('\n')
const ticket = (body, name) => {
  const tool = body.tools?.find(t => t.function?.name === name)
  assert.ok(tool, `missing ${name}`)
  const value = tool.function.parameters?.properties?.ticket?.enum?.[0] ?? systemText(body).match(/SESSION_TREE_TICKET=([^\s]+)/)?.[1]
  assert.ok(value); return value
}
const relay = createServer(async (req, res) => {
  try {
    assert.equal(req.method, 'POST'); assert.equal(req.url, '/v1/chat/completions')
    let data = ''; for await (const chunk of req) data += chunk
    const body = JSON.parse(data); assert.equal(body.model, 'phase2'); assert.equal(body.stream, true)
    requests.push(body); const index = requests.length
    assert.deepEqual((body.tools ?? []).map(t => t.function?.name).sort(), ['session_tree_propose', 'session_tree_read'], 'bound run leaked non-tree tools')
    let delta, finish
    if (index === 1) {
      assert.doesNotMatch(JSON.stringify(body), /ALPHA|BETA/)
      const t = ticket(body, 'session_tree_read'); oldTicket = t
      core('edit', fixture.nodeId)
      delta = { role: 'assistant', tool_calls: [{ index: 0, id: 'call_old', type: 'function', function: { name: 'session_tree_read', arguments: JSON.stringify({ nodeId: fixture.nodeId, ticket: t }) } }] }; finish = 'tool_calls'
    } else if (index === 2) {
      const result = body.messages.find(m => m.role === 'tool' && m.tool_call_id === 'call_old')
      assert.ok(result); assert.match(JSON.stringify(result), /ALPHA/); assert.doesNotMatch(JSON.stringify(result), /BETA/)
      delta = { role: 'assistant', content: 'HOST_OLD_DONE' }; finish = 'stop'
    } else if (index === 3) {
      assert.doesNotMatch(JSON.stringify(body), /ALPHA|call_old/)
      delta = { role: 'assistant', tool_calls: [{ index: 0, id: 'call_new', type: 'function', function: { name: 'session_tree_read', arguments: JSON.stringify({ nodeId: fixture.nodeId, ticket: ticket(body, 'session_tree_read') }) } }] }; finish = 'tool_calls'
    } else if (index === 4) {
      const result = body.messages.find(m => m.role === 'tool' && m.tool_call_id === 'call_new')
      assert.ok(result); assert.match(JSON.stringify(result), /BETA/); assert.doesNotMatch(JSON.stringify(result), /ALPHA/)
      delta = { role: 'assistant', tool_calls: [{ index: 0, id: 'call_propose', type: 'function', function: { name: 'session_tree_propose', arguments: JSON.stringify({ operations: [{ kind: 'create', parentId: fixture.rootId, title: 'Model proposal', body: 'PENDING', typeId: 'builtin.question' }, { kind: 'edit', id: fixture.rootId, title: 'Host root', body: 'Root description (reviewed)', typeId: null }], ticket: ticket(body, 'session_tree_propose') }) } }] }; finish = 'tool_calls'
    } else if (index === 5) {
      const result = body.messages.find(m => m.role === 'tool' && m.tool_call_id === 'call_propose')
      assert.ok(result); assert.match(JSON.stringify(result), /Model proposal/)
      delta = { role: 'assistant', tool_calls: [{ index: 0, id: 'call_stale', type: 'function', function: { name: 'session_tree_read', arguments: JSON.stringify({ nodeId: fixture.nodeId, ticket: oldTicket }) } }] }; finish = 'tool_calls'
    } else if (index === 6) {
      const result = body.messages.find(m => m.role === 'tool' && m.tool_call_id === 'call_stale')
      assert.ok(result); assert.doesNotMatch(JSON.stringify(result), /ALPHA|BETA/)
      delta = { role: 'assistant', content: 'HOST_NEW_DONE' }; finish = 'stop'
    } else if (index === 7) {
      assert.match(systemText(body), /BETA/)
      assert.doesNotMatch(JSON.stringify(body), /Phase 2 prompt one|call_old|call_new/)
      delta = { role: 'assistant', tool_calls: [{ index: 0, id: 'call_outside', type: 'function', function: { name: 'session_tree_propose', arguments: JSON.stringify({ operations: [{ kind: 'create', parentId: fixture.rootId, title: 'Outside proposal', body: 'OUTSIDE', typeId: 'builtin.result' }], ticket: ticket(body, 'session_tree_propose') }) } }] }; finish = 'tool_calls'
    } else if (index === 8) {
      const result = body.messages.find(m => m.role === 'tool' && m.tool_call_id === 'call_outside')
      assert.ok(result); assert.match(JSON.stringify(result), /ausserhalb|außerhalb/i)
      delta = { role: 'assistant', tool_calls: [{ index: 0, id: 'call_subtree', type: 'function', function: { name: 'session_tree_propose', arguments: JSON.stringify({ operations: [{ kind: 'create', parentId: fixture.nodeId, title: 'Subtree proposal', body: 'SUBTREE', typeId: 'builtin.result' }], ticket: ticket(body, 'session_tree_propose') }) } }] }; finish = 'tool_calls'
    } else if (index === 9) {
      const result = body.messages.find(m => m.role === 'tool' && m.tool_call_id === 'call_subtree')
      assert.ok(result); assert.match(JSON.stringify(result), /Subtree proposal/)
      delta = { role: 'assistant', content: 'HOST_SUBTREE_DONE' }; finish = 'stop'
    } else throw Error(`unexpected request ${index}`)
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
    const send = (d, f) => res.write(`data: ${JSON.stringify({ id: `chatcmpl-${index}`, object: 'chat.completion.chunk', created: 1, model: 'phase2', choices: [{ index: 0, delta: d, finish_reason: f }] })}\n\n`)
    send(delta, null); send({}, finish); res.end('data: [DONE]\n\n')
  } catch (error) { providerError = error; console.error(error.stack); if (!res.headersSent) res.writeHead(500); res.end(JSON.stringify({ error: { message: error.message } })) }
})
await new Promise(resolve => relay.listen(0, '127.0.0.1', resolve))
const portServer = createServer(); await new Promise(resolve => portServer.listen(0, '127.0.0.1', resolve)); const port = portServer.address().port; await new Promise(resolve => portServer.close(resolve))
const base = `http://127.0.0.1:${port}`
await writeFile(join(workspace, 'opencode.json'), JSON.stringify({ model: 'host/phase2', providers: { host: { name: 'Host test', package: '@opencode/ai/providers/openai-compatible', settings: { baseURL: `http://127.0.0.1:${relay.address().port}/v1` }, models: { phase2: { capabilities: { tools: true, input: ['text'], output: ['text'] }, limit: { context: 32768, output: 2048 } } } } }, plugins: ['-opencode.provider.ollama', '-opencode.provider.lmstudio', '-opencode.provider.vllm', { package: resolve(here, '../plugin') }] }))
let server, tui, password, before, after, serverLog = '', tuiLog = ''
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
async function until(fn, label) {
  const end = Date.now() + 30000
  while (Date.now() < end) { if (providerError) throw providerError; if (server?.exitCode !== null) throw Error(`server exited: ${serverLog}`); const value = await fn(); if (value) return value; await delay(100) }
  throw Error(`timeout ${label}\n${serverLog.slice(-5000)}\n${tuiLog.slice(-5000)}`)
}
async function api(path, method = 'GET', data) {
  const response = await fetch(`${base}${path}`, { method, headers: { 'content-type': 'application/json', 'x-opencode-directory': workspace, authorization: `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}` }, ...(data === undefined ? {} : { body: JSON.stringify(data) }), signal: AbortSignal.timeout(5000) })
  const text = await response.text(); if (!response.ok) throw Error(`${method} ${path}: ${response.status} ${text}`); return text ? JSON.parse(text) : null
}
async function startServer() {
  password = undefined; let startup = ''
  server = spawn(cli, ['serve', '--hostname', '127.0.0.1', '--port', String(port)], { cwd: workspace, env, stdio: ['ignore', 'pipe', 'pipe'] })
  const log = x => { startup += x; const match = startup.match(/server password ([^\s]+)\r?\n/); if (match) password = match[1]; serverLog = startup.replace(/server password [^\s]+/g, 'server password [redacted]') }
  server.stdout.on('data', log); server.stderr.on('data', log)
  await until(() => password, 'password'); await until(async () => { try { return await api('/api/info') } catch { return false } }, 'server')
}
async function stopTui() {
  if (!tui || tui.exitCode !== null) return
  tui.stdin.end()
  await Promise.race([new Promise(resolve => tui.once('exit', resolve)), delay(2000)])
  if (tui.exitCode === null) tui.kill('SIGKILL')
}
try {
  await startServer()
  const id = (await api('/api/session', 'POST', { title: 'Host Phase 2' })).data.id
  const messages = async () => {
    let path = `/api/session/${id}/message?order=asc&limit=100`, all = []; const cursors = new Set()
    while (path) { const page = await api(path); all.push(...page.data); const cursor = page.data.length ? page.cursor?.next : null; if (!cursor) break; assert.ok(!cursors.has(cursor)); cursors.add(cursor); path = `/api/session/${id}/message?cursor=${encodeURIComponent(cursor)}` }
    return all
  }
  const send = async text => apiMode ? api(`/api/session/${id}/prompt`, 'POST', { text }) : tui.stdin.write(text + '\n')
  const menu = async action => {
    await send('/sessionbaum'); await delay(300); await send(''); await delay(500)
    await send(action); await delay(600)
  }
  async function startTui() {
    const offset = tuiLog.length
    tui = spawn('python3', [resolve(here, '../spike/host-test-pty.py'), cli, '--server', base, '--session', id, '--auto', workspace], { cwd: workspace, env: { ...env, OPENCODE_PASSWORD: password }, stdio: ['pipe', 'pipe', 'pipe'] })
    tui.stdout.on('data', x => tuiLog += x); tui.stderr.on('data', x => tuiLog += x)
    await until(() => (tuiLog.slice(offset).includes('Host Phase 2') || tuiLog.slice(offset).includes('Ask anything')) && tuiLog.slice(offset).includes('phase2'), 'TUI'); await delay(1500)
  }
  if (!apiMode) {
    await startTui()
    await menu('Wurzel anlegen')
    await send('Host root'); await delay(500); await send('Root description'); await delay(500)
    await until(() => core('project').nodes.some(n => n.title === 'Host root'), 'TUI root')
    fixture = core('seed-child')
    await send(''); await delay(300)
    await menu('Aktuelle Session an Knoten binden')
    await send(fixture.rootId); await delay(500); await send('builtin.general')
    await until(() => core('project').sessions.some(s => s.sessionId === id && s.presetId === 'builtin.general'), 'TUI session binding')
    await send(''); await delay(300)
  } else {
    fixture = core('setup')
    core('bind', id, fixture.rootId)
  }
  await send('Phase 2 prompt one'); await until(async () => JSON.stringify(await messages()).includes('HOST_OLD_DONE'), 'first answer'); await api(`/api/experimental/session/${id}/wait`, 'POST'); before = await messages()
  await send('Phase 2 prompt two'); await until(async () => JSON.stringify(await messages()).includes('HOST_NEW_DONE'), 'second answer'); await api(`/api/experimental/session/${id}/wait`, 'POST'); after = await messages()
  for (const old of before) assert.deepEqual(after.find(m => m.id === old.id), old)
  assert.equal(requests.length, 6)
  const project = core('project'), proposal = project.proposals.find(p => p.operations.some(o => o.title === 'Model proposal'))
  assert.ok(proposal); assert.equal(proposal.status, 'open'); assert.ok(!project.nodes.some(n => n.title === 'Model proposal'))
  assert.equal(proposal.sources[0].sessionId, id); assert.ok(proposal.sources[0].messageIds.length); assert.ok(proposal.sources[0].messageIds.every(mid => after.some(m => m.id === mid)))
  await stopTui()
  server.kill('SIGTERM'); await new Promise(resolve => server.once('exit', resolve))
  await startServer()
  const restartedMessages = await messages()
  for (const old of after) assert.deepEqual(restartedMessages.find(m => m.id === old.id), old)
  assert.deepEqual(core('project'), project, 'open review did not survive restart')
  if (!apiMode) {
    await startTui()
    await send('/sessionbaum')
    await delay(300); await send('')
    await until(() => tuiLog.includes('Baum anzeigen'), 'tree menu')
    await send('')
    await until(() => tuiLog.includes('Baum · schreibgeschützt') && tuiLog.includes('Model proposal'), 'read-only projection')
    assert.match(tuiLog, /Host root \[offen\]/)
    assert.match(tuiLog, /Sample \[offen\]/)
    assert.match(tuiLog, /Model proposal \[vorgeschlagen\]/)
    assert.equal(requests.length, 6, 'projection made a model request')
    await send('')
    await delay(300)
    const menuStart = tuiLog.length
    await send('/sessionbaum'); await delay(300); await send('')
    await until(() => tuiLog.slice(menuStart).includes('Vorschlag prüfen'), 'review menu')
    await send('Vorschlag prüfen')
    await delay(600)
    await send(proposal.id)
    await delay(600)
    core('edit-root', fixture.rootId)
    await send('')
    await until(() => core('project').proposals.find(p => p.id === proposal.id)?.status === 'conflict', 'first acceptance conflicts')
    assert.ok(!core('project').nodes.some(n => n.title === 'Model proposal'), 'partial acceptance')
    await delay(500); await send(''); await delay(500); await send('')
    await until(() => core('project').proposals.find(p => p.id === proposal.id)?.status === 'accepted', 'explicit acceptance')
    assert.equal(requests.length, 6, 'acceptance made a model request')
    await delay(500); await send(''); await delay(300)
    const afterAcceptance = tuiLog.length
    await menu('Baum anzeigen')
    await until(() => tuiLog.slice(afterAcceptance).includes('Host root [geprüft]') && tuiLog.slice(afterAcceptance).includes('Sample [offen]') && tuiLog.slice(afterAcceptance).includes('Model proposal [geprüft]'), 'mixed status projection after acceptance')
    await send(''); await delay(300)
  }
  const invalidId = (await api('/api/session', 'POST', { title: 'Invalid anchor' })).data.id
  core('invalid-anchor', invalidId, fixture.rootId)
  await api(`/api/session/${invalidId}/prompt`, 'POST', { text: 'Must not reach provider' })
  await api(`/api/experimental/session/${invalidId}/wait`, 'POST')
  assert.equal(requests.length, 6, 'invalid anchor reached the provider')
  const secondId = (await api('/api/session', 'POST', { title: 'Host subtree' })).data.id
  core('bind', secondId, fixture.nodeId)
  await api(`/api/session/${secondId}/prompt`, 'POST', { text: 'Investigate subtree' })
  const secondMessages = async () => (await api(`/api/session/${secondId}/message?order=asc&limit=100`)).data
  await until(async () => JSON.stringify(await secondMessages()).includes('HOST_SUBTREE_DONE'), 'subtree answer')
  await api(`/api/experimental/session/${secondId}/wait`, 'POST')
  assert.equal(requests.length, 9)
  const finalProject = core('project')
  assert.ok(!finalProject.proposals.some(p => p.operations.some(o => o.title === 'Outside proposal')))
  const subtree = finalProject.proposals.find(p => p.operations.some(o => o.title === 'Subtree proposal'))
  assert.ok(subtree); assert.equal(subtree.sessionId, secondId); assert.equal(subtree.anchorId, fixture.nodeId); assert.equal(subtree.status, 'open')
  if (!apiMode) {
    const exportStart = tuiLog.length
    await menu('Markdown einmalig ausgeben')
    await send(fixture.rootId); await delay(500)
    await send(''); await delay(500)
    await until(() => tuiLog.slice(exportStart).includes('Markdown · einmalige Ausgabe'), 'one-time Markdown dialog')
    assert.ok(tuiLog.slice(exportStart).includes('Root description'), 'export content missing')
    assert.equal(requests.length, 9, 'export made a model request')
    assert.deepEqual(await messages(), restartedMessages, 'TUI operations rewrote the session transcript')
    await send('')
  }
  console.log(`PASS OpenCode v2.5.1 ${apiMode ? 'API' : 'TUI PTY'}: pinned and fresh SQLite runs, unchanged history, sourced proposal, allowlist, stale ticket, invalid anchor; restart and second-session subtree (API)${apiMode ? '' : '; TUI root, preset binding, projection, conflict/reconfirmation and Markdown dialog without model calls'}`)
} finally {
  if (keep) { await writeFile(join(root, 'requests.json'), JSON.stringify(requests, null, 2)); await writeFile(join(root, 'server.log'), serverLog); await writeFile(join(root, 'tui.log'), tuiLog); console.error(`Artifacts: ${root}`) }
  await stopTui()
  if (server && server.exitCode === null) { server.kill('SIGTERM'); await Promise.race([new Promise(resolve => server.once('exit', resolve)), delay(2000)]); if (server.exitCode === null) server.kill('SIGKILL') }
  await new Promise(resolve => relay.close(resolve)); if (!keep) await rm(root, { recursive: true, force: true })
}
