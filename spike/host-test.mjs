#!/opt/tool-node/bin/node
// Real OpenCode v2.5.1 host + deterministic OpenAI Chat Completions endpoint.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = new Set(process.argv.slice(2));
if ([...args].some(x => !['--stub', '--keep', '--api'].includes(x))) throw Error('Usage: host-test.mjs [--stub] [--api] [--keep]');
const stub = args.has('--stub');
const cli = process.env.HOST_TEST_OPENCODE || '/opt/tool-node/bin/opencode';
const version = spawnSync(cli, ['--version'], { encoding: 'utf8' });
assert.equal(version.stdout.trim(), 'opencode v2.5.1', 'requires OpenCode v2.5.1');
const root = await mkdtemp(join(tmpdir(), 'opencode-host-phase1-'));
const workspace = join(root, 'workspace');
const revision = join(root, 'revision');
for (const d of ['workspace', 'home', 'config', 'data', 'cache', 'state', 'runtime']) await mkdir(join(root, d));
await writeFile(revision, 'A');
const env = {
  HOME: join(root, 'home'), XDG_CONFIG_HOME: join(root, 'config'), XDG_DATA_HOME: join(root, 'data'),
  XDG_CACHE_HOME: join(root, 'cache'), XDG_STATE_HOME: join(root, 'state'), XDG_RUNTIME_DIR: join(root, 'runtime'),
  PATH: '/opt/tool-node/bin:/usr/local/bin:/usr/bin:/bin', TERM: 'xterm-256color', LANG: 'C.UTF-8',
  OPENCODE_DISABLE_FREE_MODELS: '1', NO_PROXY: '127.0.0.1,localhost',
};
const requests = [];
let providerError;
function systemText(body) {
  return body.messages.filter(m => m.role === 'system' || m.role === 'developer').map(m => typeof m.content === 'string' ? m.content : JSON.stringify(m.content)).join('\n');
}
function ticketFor(body) {
  const tool = body.tools?.find(t => t.function?.name === 'session_tree_read');
  assert.ok(tool, 'session_tree_read missing from outgoing tools');
  const schema = tool.function.parameters;
  const ticket = schema?.properties?.ticket?.enum?.[0] ?? systemText(body).match(/SESSION_TREE_TICKET=([^\s]+)/)?.[1];
  assert.ok(ticket, `ticket not found in schema or system marker: ${JSON.stringify(schema)}`);
  return ticket;
}
const relay = createServer(async (req, res) => {
  try {
    assert.equal(req.method, 'POST');
    assert.equal(req.url, '/v1/chat/completions');
    let data = ''; for await (const chunk of req) data += chunk;
    const body = JSON.parse(data);
    assert.equal(body.model, 'phase1');
    assert.equal(body.stream, true);
    requests.push(body);
    const index = requests.length;
    let delta, finish;
    if (stub) {
      assert.equal(index, 1, 'unexpected extra stub request');
      delta = { role: 'assistant', content: 'HOST_STUB_OK' }; finish = 'stop';
    } else if (index === 1) {
      const system = systemText(body);
      assert.match(system, /SESSION_TREE_REVISION=A/);
      assert.doesNotMatch(JSON.stringify(body), /ALPHA/);
      const ticket = ticketFor(body);
      // The file changes after the first model request has arrived but before the tool call is returned.
      await writeFile(revision, 'B');
      delta = { role: 'assistant', tool_calls: [{ index: 0, id: 'call_phase1', type: 'function', function: { name: 'session_tree_read', arguments: JSON.stringify({ nodeId: 'sample', ticket }) } }] };
      finish = 'tool_calls';
    } else if (index === 2) {
      assert.match(systemText(body), /SESSION_TREE_REVISION=A/);
      const tool = body.messages.find(m => m.role === 'tool' && m.tool_call_id === 'call_phase1');
      assert.ok(tool, 'tool result missing from subsequent request');
      const result = JSON.parse(typeof tool.content === 'string' ? tool.content : tool.content.map(x => x.text).join(''));
      assert.equal(result.revision, 'A');
      assert.match(JSON.stringify(result), /ALPHA/);
      assert.doesNotMatch(JSON.stringify(result), /BETA/);
      delta = { role: 'assistant', content: 'HOST_A_DONE' }; finish = 'stop';
    } else if (index === 3) {
      assert.match(systemText(body), /SESSION_TREE_REVISION=B/);
      assert.doesNotMatch(JSON.stringify(body), /ALPHA|call_phase1/, `old tool data in B request; matching messages: ${JSON.stringify(body.messages.filter(m => /ALPHA|call_phase1/.test(JSON.stringify(m))))}`);
      delta = { role: 'assistant', tool_calls: [{ index: 0, id: 'call_phase1_b', type: 'function', function: { name: 'session_tree_read', arguments: JSON.stringify({ nodeId: 'sample', ticket: ticketFor(body) }) } }] };
      finish = 'tool_calls';
    } else if (index === 4) {
      assert.match(systemText(body), /SESSION_TREE_REVISION=B/);
      const tool = body.messages.find(m => m.role === 'tool' && m.tool_call_id === 'call_phase1_b');
      assert.ok(tool, 'B tool result missing from subsequent request');
      const result = JSON.parse(typeof tool.content === 'string' ? tool.content : tool.content.map(x => x.text).join(''));
      assert.equal(result.revision, 'B');
      assert.match(JSON.stringify(result), /BETA/);
      assert.doesNotMatch(JSON.stringify(result), /ALPHA/);
      delta = { role: 'assistant', content: 'HOST_B_DONE' }; finish = 'stop';
    } else throw Error(`unexpected provider request ${index}`);
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    const send = (d, f) => res.write(`data: ${JSON.stringify({ id: `chatcmpl-host-${index}`, object: 'chat.completion.chunk', created: 1, model: 'phase1', choices: [{ index: 0, delta: d, finish_reason: f }] })}\n\n`);
    send(delta, null); send({}, finish); res.end('data: [DONE]\n\n');
  } catch (error) {
    providerError = error;
    console.error('Provider assertion:', error.stack);
    if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: { message: error.message } }));
  }
});
await new Promise(resolve => relay.listen(0, '127.0.0.1', resolve));
const providerPort = relay.address().port;
const portServer = createServer();
await new Promise(resolve => portServer.listen(0, '127.0.0.1', resolve));
const port = portServer.address().port;
await new Promise(resolve => portServer.close(resolve));
const base = `http://127.0.0.1:${port}`;
const config = {
  model: 'host/phase1',
  providers: { host: { name: 'Host test', package: '@opencode/ai/providers/openai-compatible', settings: { baseURL: `http://127.0.0.1:${providerPort}/v1` }, models: { phase1: { capabilities: { tools: true, input: ['text'], output: ['text'] }, limit: { context: 32768, output: 2048 } } } } },
  plugins: ['-opencode.provider.ollama', '-opencode.provider.lmstudio', '-opencode.provider.vllm', ...(stub ? [] : [{ package: resolve(here, 'plugin'), options: { revisionFile: revision } }])],
};
await writeFile(join(workspace, 'opencode.json'), JSON.stringify(config));
let server, tui;
let serverLog = '', tuiLog = '', password, before, after;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, label, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (providerError) throw providerError;
    if (server?.exitCode !== null) throw Error(`server exited ${server.exitCode}: ${serverLog}`);
    const value = await fn(); if (value) return value;
    await delay(100);
  }
  throw Error(`timeout: ${label}\nserver: ${serverLog.slice(-5000)}\ntui: ${tuiLog.slice(-5000)}`);
}
async function api(path, method = 'GET', data) {
  const response = await fetch(`${base}${path}`, { method, headers: { 'content-type': 'application/json', 'x-opencode-directory': workspace, authorization: `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}` }, ...(data === undefined ? {} : { body: JSON.stringify(data) }), signal: AbortSignal.timeout(5000) });
  const text = await response.text();
  if (!response.ok) throw Error(`${method} ${path}: ${response.status} ${text}`);
  return text ? JSON.parse(text) : null;
}
try {
  server = spawn(cli, ['serve', '--hostname', '127.0.0.1', '--port', String(port)], { cwd: workspace, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let startup = '';
  const log = x => {
    startup += x.toString();
    const match = startup.match(/server password ([^\s]+)\r?\n/);
    if (match) password = match[1];
    serverLog = startup.replace(/server password [^\s]+/g, 'server password [redacted]');
  };
  server.stdout.on('data', log); server.stderr.on('data', log);
  await until(() => password, 'server password');
  await until(async () => { try { return await api('/api/info'); } catch { return false; } }, 'server ready');
  const session = (await api('/api/session', 'POST', { title: 'Host Phase 1' })).data;
  const id = session.id;
  assert.ok(id, JSON.stringify(session));
  const messagePath = `/api/session/${id}/message?order=asc&limit=100`;
  const messages = async () => {
    const all = [];
    let path = messagePath;
    const cursors = new Set();
    while (path) {
      const page = await api(path);
      assert.ok(Array.isArray(page.data), 'unexpected messages response');
      all.push(...page.data);
      const cursor = page.data.length ? page.cursor?.next : null;
      if (!cursor) break;
      assert.ok(!cursors.has(cursor), 'message pagination loop');
      cursors.add(cursor);
      path = `/api/session/${id}/message?cursor=${encodeURIComponent(cursor)}`;
    }
    return all;
  };
  const send = async text => {
    if (args.has('--api')) await api(`/api/session/${id}/prompt`, 'POST', { text });
    else { tui.stdin.write(text + '\n'); }
  };
  if (!args.has('--api')) {
    tui = spawn('python3', [join(here, 'host-test-pty.py'), cli, '--server', base, '--session', id, '--auto', workspace], { cwd: workspace, env: { ...env, OPENCODE_PASSWORD: password }, stdio: ['pipe', 'pipe', 'pipe'] });
    tui.stdout.on('data', x => tuiLog += x); tui.stderr.on('data', x => tuiLog += x);
    await until(() => (tuiLog.includes('Host Phase 1') || tuiLog.includes('Ask anything')) && tuiLog.includes('phase1'), 'TUI ready with selected model');
    await delay(1500);
  }
  await send('Phase 1 prompt one');
  const marker1 = stub ? 'HOST_STUB_OK' : 'HOST_A_DONE';
  await until(async () => JSON.stringify(await messages()).includes(marker1), 'first answer');
  await api(`/api/experimental/session/${id}/wait`, 'POST');
  before = await messages();
  assert.ok(before.length > 0 && before.every(m => typeof m.id === 'string'), 'messages lack IDs');
  assert.equal(new Set(before.map(m => m.id)).size, before.length, 'duplicate message IDs');
  if (!stub) {
    await send('Phase 1 prompt two');
    await until(async () => JSON.stringify(await messages()).includes('HOST_B_DONE'), 'second answer');
    await api(`/api/experimental/session/${id}/wait`, 'POST');
    after = await messages();
    for (const old of before) {
      const current = after.find(m => m.id === old.id);
      assert.deepEqual(current, old, `stored message ${old.id} changed`);
    }
    assert.equal(requests.length, 4);
  }
  console.log(`PASS: OpenCode v2.5.1 ${args.has('--api') ? 'API (not TUI)' : 'TUI via PTY'} ${stub ? 'minimal provider stub' : 'A/tool A/new prompt B and stored messages'}; session ${id}`);
} finally {
  if (args.has('--keep')) {
    await writeFile(join(root, 'provider-requests.json'), JSON.stringify(requests, null, 2));
    if (before) await writeFile(join(root, 'messages-before.json'), JSON.stringify(before, null, 2));
    if (after) await writeFile(join(root, 'messages-after.json'), JSON.stringify(after, null, 2));
    await writeFile(join(root, 'server.log'), serverLog); await writeFile(join(root, 'tui.log'), tuiLog);
    console.error(`Artifacts: ${root}`);
  }
  if (tui && tui.exitCode === null) {
    tui.stdin.end();
    await Promise.race([new Promise(resolve => tui.once('exit', resolve)), delay(2000)]);
    if (tui.exitCode === null) tui.kill('SIGKILL');
  }
  if (server && server.exitCode === null) {
    server.kill('SIGTERM');
    await Promise.race([new Promise(resolve => server.once('exit', resolve)), delay(2000)]);
    if (server.exitCode === null) server.kill('SIGKILL');
  }
  await new Promise(resolve => relay.close(resolve));
  if (!args.has('--keep')) await rm(root, { recursive: true, force: true });
}
