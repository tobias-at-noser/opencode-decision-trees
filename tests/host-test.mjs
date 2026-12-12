#!/usr/bin/env node
// Real OpenCode v2.5.1, isolated profile, normal TUI and loopback deterministic provider.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const cli = process.env.HOST_TEST_OPENCODE || 'opencode'
const bun = process.env.HOST_TEST_BUN || 'bun'
const plugin = process.env.HOST_TEST_PLUGIN
assert.equal(spawnSync(cli, ['--version'], { encoding: 'utf8' }).stdout.trim(), 'opencode v2.5.1')
const apiMode = process.argv.includes('--api')
const Terminal = apiMode ? null : (await import('@xterm/headless')).default.Terminal
const keep = process.argv.includes('--keep')
const tempParent = process.env.HOST_TEST_TMPDIR || tmpdir()
await mkdir(tempParent, { recursive: true })
const root = await mkdtemp(join(tempParent, 'opencode-host-phase2-'))
const workspace = join(root, 'workspace')
for (const d of ['workspace', 'home', 'config', 'data', 'cache', 'state', 'runtime']) await mkdir(join(root, d))
const env = { HOME: join(root, 'home'), XDG_CONFIG_HOME: join(root, 'config'), XDG_DATA_HOME: join(root, 'data'), XDG_CACHE_HOME: join(root, 'cache'), XDG_STATE_HOME: join(root, 'state'), XDG_RUNTIME_DIR: join(root, 'runtime'), PATH: process.env.PATH, TERM: 'xterm-256color', LANG: 'C.UTF-8', OPENCODE_DISABLE_FREE_MODELS: '1', NO_PROXY: '127.0.0.1,localhost' }
if (process.env.HOST_TEST_GIT_CONFIG) env.GIT_CONFIG_GLOBAL = process.env.HOST_TEST_GIT_CONFIG
function core(action, ...args) {
  const result = spawnSync(bun, [join(here, 'host-workspace.ts'), workspace, action, ...args], { encoding: 'utf8', env })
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
await writeFile(join(workspace, 'opencode.json'), JSON.stringify({ model: 'host/phase2', providers: { host: { name: 'Host test', package: '@opencode/ai/providers/openai-compatible', settings: { baseURL: `http://127.0.0.1:${relay.address().port}/v1` }, models: { phase2: { capabilities: { tools: true, input: ['text'], output: ['text'] }, limit: { context: 32768, output: 2048 } } } } }, plugins: ['-opencode.provider.ollama', '-opencode.provider.lmstudio', '-opencode.provider.vllm', plugin || resolve(here, '..')] }))
let server, tui, screen, password, before, after, serverLog = '', tuiLog = ''
const screenText = () => screen ? Array.from({ length: screen.rows }, (_, row) =>
  screen.buffer.active.getLine(screen.buffer.active.viewportY + row)?.translateToString(true) ?? '').join('\n') : ''
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
// OpenCode may install dependencies before the first workspace request finishes.
const hostTimeout = plugin ? 120000 : 30000
async function until(fn, label) {
  const end = Date.now() + hostTimeout
  while (Date.now() < end) { if (providerError) throw providerError; if (server?.exitCode !== null) throw Error(`server exited: ${serverLog}`); const value = await fn(); if (value) return value; await delay(100) }
  throw Error(`timeout ${label}\n${serverLog.slice(-5000)}\n${screenText()}`)
}
async function api(path, method = 'GET', data) {
  const response = await fetch(`${base}${path}`, { method, headers: { 'content-type': 'application/json', 'x-opencode-directory': workspace, authorization: `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}` }, ...(data === undefined ? {} : { body: JSON.stringify(data) }), signal: AbortSignal.timeout(hostTimeout) })
    .catch(error => { throw new Error(`${method} ${path}: ${error.message}`, { cause: error }) })
  const text = await response.text(); if (!response.ok) throw Error(`${method} ${path}: ${response.status} ${text}`); return text ? JSON.parse(text) : null
}
async function startServer() {
  password = undefined; let startup = ''
  // Match a shared server: its working directory is not the TUI's workspace.
  server = spawn(cli, ['serve', '--hostname', '127.0.0.1', '--port', String(port)], { cwd: apiMode ? workspace : root, env, stdio: ['ignore', 'pipe', 'pipe'] })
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
async function checkNativeMap(finalProject) {
  const type = 'rpc.sessionbaum-native-review.confirmed'
  const controller = new AbortController()
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)])
  const auth = `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}`
  const stream = await fetch(`${base}/api/event?${new URLSearchParams({ types: type })}`, { headers: { authorization: auth, accept: 'text/event-stream' }, signal })
  assert.equal(stream.status, 200)
  const reader = stream.body.pipeThrough(new TextDecoderStream()).getReader()
  let pending = ''
  async function eventOfType(name) {
    while (true) {
      const newline = pending.indexOf('\n')
      if (newline === -1) {
        const { done, value } = await reader.read()
        assert.ok(!done, `stream ended before ${name}`)
        pending += value
      } else {
        const line = pending.slice(0, newline).trimEnd()
        pending = pending.slice(newline + 1)
        if (!line.startsWith('data:')) continue
        const event = JSON.parse(line.slice(5))
        if (event.type === name) return event
      }
    }
  }
  const rpc = (method, input) => api(`/api/rpc/sessionbaum-native-review/${method}?${new URLSearchParams({ 'location[directory]': workspace })}`, 'POST', { input })
  try {
    await eventOfType('server.connected')
    const nonce = randomBytes(32).toString('hex')
    await assert.rejects(rpc('challenge', { nonce: 'not-a-nonce' }), /400/)
    assert.deepEqual((await rpc('challenge', { nonce })).output, {})
    const event = await eventOfType(type)
    assert.equal(event.location.directory, workspace)
    assert.deepEqual(event.data, { nonce })
    const expected = [...finalProject.nodes.map(n => ({ ...n, provisional: false })), ...finalProject.provisionalNodes]
      .map(({ id, parentId, title, status, provisional }) => ({ id, parentId, title, status, provisional }))
    const parentOf = id => expected.find(node => node.id === id)?.parentId
    const map = { revision: finalProject.revision, treeId: fixture.rootId, nodes: expected, proposals: finalProject.proposals
      .filter(({ status }) => status === 'open' || status === 'conflict')
      .map(({ id, anchorId, status, provisional, anchorUnavailable, operations }) => ({ id, anchorId, status, provisional, anchorUnavailable, affectedIds: [...new Set(operations.flatMap(op => [op.id, op.parentId, ...(['move', 'prune'].includes(op.kind) ? [parentOf(op.id)] : [])]).filter(Boolean))] })), binding: null }
    await assert.rejects(rpc('map', {}), /400/)
    assert.deepEqual((await rpc('map', { sessionId: null })).output, map)
    assert.deepEqual((await rpc('map', { sessionId: 'setup' })).output, { ...map, binding: { nodeId: fixture.rootId } })
    assert.deepEqual(core('project'), finalProject, 'map changed the workspace')
    const subtree = finalProject.proposals.find(p => p.operations.some(o => o.title === 'Subtree proposal'))
    assert.ok(subtree)
    await assert.rejects(rpc('preview', { treeId: fixture.rootId }), /400/)
    // 2.5.1 strips unknown object properties before invoking the handler.
    assert.equal((await rpc('preview', { treeId: fixture.rootId, proposalId: subtree.id, extra: true })).output.status, 'ready')
    const foreign = core('preview', subtree.id)
    await assert.rejects(rpc('accept', { treeId: fixture.rootId, previewId: foreign.id }))
    const { output: ready } = await rpc('preview', { treeId: fixture.rootId, proposalId: subtree.id })
    assert.equal(ready.status, 'ready'); assert.equal(ready.reason, null)
    assert.equal(ready.preview.proposalId, subtree.id)
    assert.equal(ready.preview.changes[0].after.title, 'Subtree proposal')
    assert.equal(ready.preview.changes[0].after.parentTitle, 'Sample')
    await assert.rejects(rpc('accept', { treeId: 'wrong', previewId: ready.preview.id }))
    assert.deepEqual(core('project'), finalProject, 'preview or rejected acceptance changed project')
    const accepted = (await rpc('accept', { treeId: fixture.rootId, previewId: ready.preview.id })).output
    assert.equal(accepted.status, 'accepted')
    assert.deepEqual((await rpc('accept', { treeId: fixture.rootId, previewId: ready.preview.id })).output, accepted)
    const after = core('project')
    assert.equal(after.nodes.find(n => n.id === subtree.operations[0].id)?.title, 'Subtree proposal')
    assert.deepEqual(after.nodes.filter(n => n.id !== subtree.operations[0].id), finalProject.nodes)
    const conflictProposal = core('native-conflict', fixture.nodeId)
    const conflictPreview = (await rpc('preview', { treeId: fixture.rootId, proposalId: conflictProposal.id })).output
    assert.equal(conflictPreview.status, 'ready')
    core('native-edit', fixture.nodeId)
    const conflict = (await rpc('accept', { treeId: fixture.rootId, previewId: conflictPreview.preview.id })).output
    assert.equal(conflict.status, 'conflict')
    assert.ok(conflict.conflicts.length)
    assert.equal(conflict.revision, null); assert.equal(conflict.blocked, null)
    assert.equal(conflict.nextPreview.changes[0].before.title, 'Concurrent child')
    assert.equal(conflict.nextPreview.changes[0].after.title, 'Reviewed child')
    assert.equal(core('project').nodes.find(n => n.id === fixture.nodeId)?.title, 'Concurrent child')
    assert.deepEqual((await rpc('accept', { treeId: fixture.rootId, previewId: conflictPreview.preview.id })).output, conflict)
    const confirmed = (await rpc('accept', { treeId: fixture.rootId, previewId: conflict.nextPreview.id })).output
    assert.equal(confirmed.status, 'accepted')
    assert.equal(core('project').nodes.find(n => n.id === fixture.nodeId)?.title, 'Reviewed child')
  } finally { controller.abort(); reader.releaseLock() }
}
// Optional local integration with the installed OpenChamber backend and extension.
async function checkNativeMapProxy(finalProject) {
  const proxyModule = process.env.SESSION_TREE_GUEST_PROXY_MODULE
  const mapBridgeModule = process.env.SESSION_TREE_GUEST_REVIEW_BRIDGE_MODULE
  if (!proxyModule && !mapBridgeModule) return
  assert.ok(proxyModule && mapBridgeModule, 'Pass the installed proxy and the tree map bridge')
  const { createGuestOpenCodeProvider } = await import(pathToFileURL(proxyModule))
  const { readVerifiedProjection: read, previewVerifiedProposal: preview, acceptVerifiedProposal: accept } = await import(pathToFileURL(mapBridgeModule))
  let target = base
  const headers = { authorization: `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}` }
  const token = randomBytes(32).toString('hex')
  const other = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.write('data: {"type":"server.connected"}\n\n')
  })
  await new Promise(resolve => other.listen(0, '127.0.0.1', resolve))
  const provider = createGuestOpenCodeProvider({
    currentGuest: async () => ({ enabled: true, service: { entry: 'service.js', runtime: 'host', provides: ['opencode'] }, capabilityGrants: ['service', 'opencode'] }),
    buildOpenCodeUrl: route => `${target}${route}`,
    getOpenCodeAuthHeaders: () => headers,
  })
  try {
    const { OPENCHAMBER_OPENCODE_URL: proxy } = await provider.environmentFor({ guestId: 'session-tree-native-map-test', token })
    const request = { directory: workspace, proxy, token, discover: async () => ({ url: base, headers }) }
    const data = await read({ ...request, sessionId: 'setup' })
    assert.equal(data.revision, finalProject.revision)
    assert.ok(data.nodes.some(n => n.id === fixture.rootId))
    assert.deepEqual(data.binding, { nodeId: fixture.rootId })
    assert.equal((await read({ ...request, sessionId: 'unbound' })).binding, null)
    const proposal = core('native-proxy', fixture.nodeId)
    const beforeReview = core('project')
    const previewInput = { ...request, treeId: fixture.rootId, proposalId: proposal.id }
    const ready = await preview(previewInput)
    assert.equal(ready.status, 'ready')
    assert.equal(ready.preview.changes[0].after.title, 'Proxy review fixture')
    assert.equal(ready.preview.changes[0].after.parentTitle, 'Sample')
    const acceptInput = { ...request, treeId: fixture.rootId, previewId: ready.preview.id }
    const directUrl = new URL('/api/rpc/sessionbaum-native-review/accept', proxy)
    directUrl.searchParams.set('location[directory]', workspace)
    const direct = await fetch(directUrl, {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ input: { treeId: fixture.rootId, previewId: ready.preview.id } }),
    })
    assert.ok(!direct.ok, `guest proxy exposed plugin RPC: ${direct.status}`)
    target = `http://127.0.0.1:${other.address().port}`
    await assert.rejects(read({ ...request, timeout: 700 }))
    await assert.rejects(preview({ ...previewInput, timeout: 700 }))
    await assert.rejects(accept({ ...acceptInput, timeout: 700 }))
    assert.deepEqual(core('project'), beforeReview, 'wrong-service or direct proxy request changed the workspace')
    target = base
    const accepted = await accept(acceptInput)
    assert.equal(accepted.status, 'accepted')
    assert.equal(accepted.proposalId, proposal.id)
    assert.equal(core('project').nodes.find(n => n.id === proposal.operations[0].id)?.title, 'Proxy review fixture')
    console.log('PASS OpenChamber guest proxy + real OpenCode: verified map, preview, accept; direct RPC and wrong-server rejection')
  } finally {
    await provider.stop()
    other.closeAllConnections()
    await new Promise(resolve => other.close(resolve))
  }
}
try {
  await startServer()
  const createSession = async title => (await api('/api/session', 'POST', { title, location: { directory: workspace } })).data.id
  const id = await createSession('Host Phase 2')
  const messages = async () => {
    let path = `/api/session/${id}/message?order=asc&limit=100`, all = []; const cursors = new Set()
    while (path) { const page = await api(path); all.push(...page.data); const cursor = page.data.length ? page.cursor?.next : null; if (!cursor) break; assert.ok(!cursors.has(cursor)); cursors.add(cursor); path = `/api/session/${id}/message?cursor=${encodeURIComponent(cursor)}` }
    return all
  }
  const type = async text => {
    tui.stdin.write(text)
    await delay(100) // Keep Enter out of the terminal's paste detection window.
  }
  const send = async text => {
    if (apiMode) return api(`/api/session/${id}/prompt`, 'POST', { text })
    if (text) await type(text)
    tui.stdin.write('\r')
  }
  // A PTY emits screen diffs. Match visible text rather than raw bytes or old dialogs.
  const waitText = text => until(() => screenText().includes(text), `TUI: ${text}`)
  const enter = async (input, text) => {
    await send(input)
    await waitText(text)
  }
  const dismiss = async text => {
    await waitText(text)
    await send('')
    await until(() => !screenText().includes(text), `TUI: close ${text}`)
  }
  const escape = async text => {
    await waitText(text)
    tui.stdin.write('\x1b')
    await until(() => !screenText().includes(text), `TUI: cancel ${text}`)
  }
  const openMenu = async () => {
    tui.stdin.write('/sessionbaum')
    await waitText('Sessionbaum') // Wait for the plugin command in autocomplete.
    await enter('', 'Baum anzeigen')
    await waitText('Sessionbaum') // The open menu uses the same display name.
  }
  const menu = async (action, next) => {
    await openMenu()
    await enter(action, next)
  }
  async function startTui() {
    screen?.dispose()
    const terminal = new Terminal({ rows: 40, cols: 120, allowProposedApi: true })
    screen = terminal
    tui = spawn('python3', [resolve(here, '../spike/host-test-pty.py'), '--raw-input', cli, '--server', base, '--session', id, '--auto', workspace], { cwd: workspace, env: { ...env, OPENCODE_PASSWORD: password }, stdio: ['pipe', 'pipe', 'pipe'] })
    tui.stdout.on('data', x => { tuiLog += x; terminal.write(x) }); tui.stderr.on('data', x => tuiLog += x)
    await waitText('phase2 Host test')
  }
  if (!apiMode) {
    await startTui()
    await menu('Wurzel anlegen', 'Wurzeltitel')
    await enter('Host root', 'Wurzelbeschreibung')
    await send('Root description')
    await until(() => core('project').nodes.some(n => n.title === 'Host root'), 'TUI root')
    fixture = core('seed-child')
    await dismiss(`"id": "${fixture.rootId}"`)
    await menu('Aktuelle Session an Knoten binden', 'Knoten-ID')
    await enter(fixture.rootId, 'Preset-ID'); await send('builtin.general')
    await until(() => core('project').sessions.some(s => s.sessionId === id && s.presetId === 'builtin.general'), 'TUI session binding')
    await dismiss('Session gebunden')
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
    await openMenu()
    await send('')
    await waitText('Baum · schreibgeschützt')
    assert.match(screenText(), /Host root \[offen\]/)
    assert.match(screenText(), /Sample \[offen\]/)
    assert.match(screenText(), /Model proposal \[vorgeschlagen\]/)
    assert.equal(requests.length, 6, 'projection made a model request')
    await dismiss('Baum · schreibgeschützt')
    const reviewFixture = core('review-fixture', fixture.rootId)
    const selectionTitle = 'Vorschlag auswählen'
    const confirmationTitle = 'Vorschau · ausdrücklich annehmen?'
    const pathA = 'Host root / Pfad\\u0009A / Gleich'
    const pathB = 'Host root / Pfad B / Gleich'
    const openReview = () => menu('Vorschlag prüfen', selectionTitle)
    const selectPath = async path => {
      await enter(path, confirmationTitle)
    }
    let snapshot = core('snapshot')
    await openReview()
    await waitText(pathA); await waitText(pathB)
    const selection = screenText()
    assert.ok(!selection.includes('Nur angenommen'), 'accepted proposal was selectable')
    assert.ok(!selection.includes('Nur abgelehnt'), 'rejected proposal was selectable')
    for (const path of [pathA, pathB]) {
      const option = selection.slice(selection.indexOf(path), selection.indexOf(path) + 180)
      assert.match(option, /open|offen/i, `status missing for ${path}`)
      assert.match(option, /änder|create|erstell|anleg|neu|hinzufüg|operation/i, `change summary missing for ${path}`)
    }
    await escape(selectionTitle)
    assert.deepEqual(core('snapshot'), snapshot, 'canceling selection wrote workspace data or a preview')
    assert.equal(requests.length, 6, 'selection made a model request')

    // Select the second duplicate by its full path, not by its shared leaf title.
    await openReview()
    await selectPath(pathB)
    let previewSnapshot = core('snapshot')
    const newPreviews = (before, after) => after.records.filter(row => row.kind === 'preview' && !before.records.some(old => old.kind === 'preview' && old.id === row.id)).map(row => JSON.parse(row.data))
    assert.deepEqual(newPreviews(snapshot, previewSnapshot).map(p => p.proposalId), [reviewFixture.second], 'wrong duplicate proposal previewed')
    snapshot = previewSnapshot
    await escape(confirmationTitle)
    assert.deepEqual(core('snapshot'), snapshot, 'canceling preview changed workspace data')
    assert.equal(core('project').proposals.find(p => p.id === reviewFixture.second)?.status, 'open')

    await openReview()
    await selectPath('Host root')
    previewSnapshot = core('snapshot')
    assert.deepEqual(newPreviews(snapshot, previewSnapshot).map(p => p.proposalId), [proposal.id], 'wrong root proposal previewed')
    core('edit-root', fixture.rootId)
    await send('')
    await until(() => core('project').proposals.find(p => p.id === proposal.id)?.status === 'conflict', 'first acceptance conflicts')
    assert.ok(!core('project').nodes.some(n => n.title === 'Model proposal'), 'partial acceptance')
    await waitText('Konflikt · keine Änderung angenommen')
    await enter('', confirmationTitle)
    assert.equal(core('project').proposals.find(p => p.id === proposal.id)?.status, 'conflict', 'conflict was accepted without reconfirmation')
    snapshot = core('snapshot')
    await escape(confirmationTitle)
    assert.deepEqual(core('snapshot'), snapshot, 'canceling conflict reconfirmation changed workspace data')
    await openReview()
    const conflictOption = screenText().slice(screenText().indexOf('Host root'), screenText().indexOf('Host root') + 180)
    assert.match(conflictOption, /conflict|konflikt/i, 'conflicted proposal is missing its status')
    await selectPath('Host root')
    previewSnapshot = core('snapshot')
    assert.deepEqual(newPreviews(snapshot, previewSnapshot).map(p => p.proposalId), [proposal.id], 'wrong conflict proposal previewed')
    await send('')
    await until(() => core('project').proposals.find(p => p.id === proposal.id)?.status === 'accepted', 'explicit acceptance')
    assert.equal(requests.length, 6, 'acceptance made a model request')
    await dismiss('Ergebnis')
    await menu('Baum anzeigen', 'Baum · schreibgeschützt')
    await waitText('Host root [geprüft]')
    assert.match(screenText(), /Sample \[offen\]/)
    assert.match(screenText(), /Model proposal \[geprüft\]/)
    await dismiss('Baum · schreibgeschützt')
  }
  const invalidId = await createSession('Invalid anchor')
  core('invalid-anchor', invalidId, fixture.rootId)
  await api(`/api/session/${invalidId}/prompt`, 'POST', { text: 'Must not reach provider' })
  await api(`/api/experimental/session/${invalidId}/wait`, 'POST')
  assert.equal(requests.length, 6, 'invalid anchor reached the provider')
  const secondId = await createSession('Host subtree')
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
  await checkNativeMapProxy(finalProject)
  await checkNativeMap(core('project'))
  if (!apiMode) {
    await menu('Markdown einmalig ausgeben', 'Knoten-IDs')
    await enter(fixture.rootId, 'Ausgabevorschau')
    await enter('', 'Markdown · einmalige Ausgabe')
    assert.match(screenText(), /Root description/, 'export content missing')
    assert.equal(requests.length, 9, 'export made a model request')
    assert.deepEqual(await messages(), restartedMessages, 'TUI operations rewrote the session transcript')
    await send('')
  }
  console.log(`PASS OpenCode v2.5.1 ${apiMode ? 'API' : 'TUI PTY'}: pinned and fresh SQLite runs, unchanged history, sourced proposal, allowlist, stale ticket, invalid anchor; restart, second-session subtree and native review RPC/SSE${apiMode ? '' : '; TUI root, preset binding, projection, proposal selection/cancellation, conflict/reconfirmation and Markdown dialog without model calls'}`)
} finally {
  if (keep) { await writeFile(join(root, 'requests.json'), JSON.stringify(requests, null, 2)); await writeFile(join(root, 'server.log'), serverLog); await writeFile(join(root, 'tui.log'), tuiLog); console.error(`Artifacts: ${root}`) }
  await stopTui()
  screen?.dispose()
  if (server && server.exitCode === null) { server.kill('SIGTERM'); await Promise.race([new Promise(resolve => server.once('exit', resolve)), delay(2000)]); if (server.exitCode === null) server.kill('SIGKILL') }
  await new Promise(resolve => relay.close(resolve)); if (!keep) await rm(root, { recursive: true, force: true })
}
