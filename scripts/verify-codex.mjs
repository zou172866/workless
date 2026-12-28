import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const repoRoot = fs.realpathSync.native(fileURLToPath(new URL('../', import.meta.url)));
const marketName = 'workless-local';
const pluginId = `workless@${marketName}`;

const REPRO_RULE = JSON.parse(
  spawnSync(process.execPath, [path.join(repoRoot, 'plugins', 'workless', 'hooks', 'inject.mjs'), 'repro'], {
    input: '',
    encoding: 'utf8',
    windowsHide: true,
  }).stdout,
).hookSpecificOutput.additionalContext;

const SIMPLE_RULE = JSON.parse(
  spawnSync(process.execPath, [path.join(repoRoot, 'plugins', 'workless', 'hooks', 'inject.mjs'), 'simple'], {
    input: '',
    encoding: 'utf8',
    windowsHide: true,
  }).stdout,
).hookSpecificOutput.additionalContext;

function resolveCodex() {
  if (process.env.CODEX_BIN) return { cmd: process.env.CODEX_BIN, prefix: [] };
  if (process.platform !== 'win32') return { cmd: 'codex', prefix: [] };
  const exe = spawnSync('where.exe', ['codex.exe'], { encoding: 'utf8', windowsHide: true });
  if (exe.status === 0 && exe.stdout.trim()) {
    return { cmd: exe.stdout.trim().split(/\r?\n/)[0].trim(), prefix: [] };
  }
  const cmd = spawnSync('where.exe', ['codex.cmd'], { encoding: 'utf8', windowsHide: true });
  if (cmd.status === 0 && cmd.stdout.trim()) {
    const cmdPath = cmd.stdout.trim().split(/\r?\n/)[0].trim();
    const jsPath = path.join(path.dirname(cmdPath), 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    if (fs.existsSync(jsPath)) return { cmd: process.execPath, prefix: [jsPath] };
  }
  return { cmd: 'codex', prefix: [] };
}

const codexRunner = resolveCodex();

function makeSandbox(label) {
  const parent = fs.realpathSync.native(os.tmpdir());
  const home = fs.mkdtempSync(path.join(parent, `workless-${label}-`));
  const cwd = path.join(home, 'workspace');
  const codexHome = path.join(home, '.codex');
  const tmp = path.join(home, 'tmp');
  for (const dir of [cwd, codexHome, tmp, path.join(cwd, '.git')]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const env = {
    PATH: path.dirname(process.execPath) + path.delimiter + process.env.PATH,
    HOME: home,
    USERPROFILE: home,
    APPDATA: home,
    LOCALAPPDATA: home,
    TEMP: tmp,
    TMP: tmp,
    CODEX_HOME: codexHome,
  };
  for (const key of ['SystemRoot', 'ComSpec', 'PATHEXT']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return {
    parent,
    home,
    cwd,
    codexHome,
    env,
    cleanup() {
      assert.equal(path.dirname(home), parent);
      assert.equal(fs.realpathSync.native(home), home);
      fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}

function codexJson(sb, args) {
  const r = spawnSync(codexRunner.cmd, [...codexRunner.prefix, ...args, '--json'], {
    cwd: sb.cwd,
    env: sb.env,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 30000,
    input: '',
  });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`codex ${args.join(' ')} failed (${r.status}): ${r.stderr}`);
  return JSON.parse(r.stdout);
}

async function listHooks(sb) {
  const child = spawn(codexRunner.cmd, [...codexRunner.prefix, 'app-server', '--stdio'], {
    cwd: sb.cwd,
    env: sb.env,
    windowsHide: true,
  });
  const closed = once(child, 'close');
  const rl = createInterface({ input: child.stdout });
  const send = (msg) => child.stdin.write(JSON.stringify(msg) + '\n');
  let diag = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { diag = (diag + d).slice(-1500); });
  const timer = setTimeout(() => child.kill(), 30000);
  try {
    send({
      method: 'initialize',
      id: 0,
      params: { clientInfo: { name: 'workless-verify', version: '0.1.0' }, capabilities: { experimentalApi: true } },
    });
    for await (const line of rl) {
      const msg = JSON.parse(line);
      if (msg.method) continue;
      if (msg.error) throw new Error(msg.error.message);
      if (msg.id === 0) {
        assert.equal(path.resolve(msg.result.codexHome), sb.codexHome, 'Expected isolated CODEX_HOME');
        send({ method: 'initialized' });
        send({ method: 'hooks/list', id: 1, params: { cwds: [sb.cwd] } });
      } else if (msg.id === 1) {
        return msg.result.data[0];
      }
    }
    throw new Error('app-server closed before hooks/list: ' + diag);
  } finally {
    clearTimeout(timer);
    child.stdin.end();
    await closed;
  }
}

async function withLoopbackServer(fn) {
  const requests = [];
  const server = createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/v1/responses') {
      res.writeHead(404).end();
      return;
    }
    const bufs = [];
    for await (const chunk of req) bufs.push(chunk);
    const body = JSON.parse(Buffer.concat(bufs).toString('utf8'));
    const turn = requests.push(body);
    const resp = {
      id: `resp_${turn}`,
      object: 'response',
      created_at: Math.floor(Date.now() / 1000),
      status: 'in_progress',
      model: body.model,
      output: [],
    };
    const item = {
      id: `msg_${turn}`,
      type: 'message',
      role: 'assistant',
      status: 'completed',
      content: [{ type: 'output_text', text: `LOOPBACK_REPLY_${turn}`, annotations: [] }],
    };
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    const send = (type, fields) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...fields })}\n\n`);
    send('response.created', { response: resp });
    send('response.output_item.added', { output_index: 0, item: { ...item, content: [], status: 'in_progress' } });
    send('response.output_item.done', { output_index: 0, item });
    send('response.completed', {
      response: { ...resp, status: 'completed', output: [item], usage: { input_tokens: 120, output_tokens: 8, total_tokens: 128 } },
    });
    res.end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}/v1`;
    return await fn({ baseUrl, requests });
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

async function runExec(sb, baseUrl, extraArgs, prompt) {
  const args = [
    ...codexRunner.prefix,
    'exec',
    '--json',
    '--skip-git-repo-check',
    '-s', 'read-only',
    '-c', 'model_provider="localverify"',
    '-c', `model_providers.localverify={name="localverify",base_url="${baseUrl}",wire_api="responses",supports_websockets=false,requires_openai_auth=false,request_max_retries=0,stream_max_retries=0}`,
    '-c', 'model="gpt-5.4"',
    ...extraArgs,
    prompt,
  ];
  const child = spawn(codexRunner.cmd, args, { cwd: sb.cwd, env: sb.env, windowsHide: true });
  child.stdin.end();
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (d) => { stdout += d; });
  child.stderr.setEncoding('utf8').on('data', (d) => { stderr += d; });
  const [status] = await once(child, 'close');
  assert.equal(status, 0, `codex exec failed (${status}): ${stderr.slice(-500)}`);
  let threadId = null;
  for (const line of stdout.trim().split('\n')) {
    try {
      const ev = JSON.parse(line);
      if (ev.type === 'thread.started' && ev.thread_id) threadId = ev.thread_id;
    } catch {}
  }
  return { threadId, stdout, stderr };
}

function itemText(item) {
  return (item.content ?? []).map((c) => c.text ?? '').join('\n');
}

function normalizeVisible(items) {
  return items.map(({ role, type, content }) => ({ role, type, content }));
}

async function verifyPrimary() {
  const sb = makeSandbox('main');
  try {
    // Copy repo into a path with spaces to verify "${PLUGIN_ROOT}" expansion on Windows.
    const spacedRepo = path.join(sb.home, 'workless space repo');
    fs.cpSync(path.join(repoRoot, '.agents'), path.join(spacedRepo, '.agents'), { recursive: true });
    fs.cpSync(path.join(repoRoot, 'plugins'), path.join(spacedRepo, 'plugins'), { recursive: true });

    const added = codexJson(sb, ['plugin', 'marketplace', 'add', spacedRepo]);
    assert.equal(added.marketplaceName, marketName);
    const installed = codexJson(sb, ['plugin', 'add', pluginId]);
    assert.equal(installed.pluginId, pluginId);
    const rel = path.relative(sb.codexHome, fs.realpathSync.native(installed.installedPath));
    assert.ok(rel && !rel.startsWith('..') && !path.isAbsolute(rel), 'Plugin must install inside temp CODEX_HOME');

    // I2-I3: hooks/list discovery
    const list1 = await listHooks(sb);
    assert.deepEqual(list1.errors, [], 'hooks/list reported errors');
    assert.deepEqual(list1.warnings, [], 'hooks/list reported warnings');
    const ours = list1.hooks.filter((h) => h.pluginId === pluginId).sort((a, b) => a.displayOrder - b.displayOrder);
    assert.equal(ours.length, 2, 'Expected exactly 2 hooks');
    assert.equal(ours[0].key, `${pluginId}:hooks/hooks.json:user_prompt_submit:0:0`);
    assert.equal(ours[0].eventName, 'userPromptSubmit');
    assert.equal(ours[0].statusMessage, '缺陷先复现');
    assert.equal(ours[0].timeoutSec, 2);
    assert.equal(ours[0].trustStatus, 'untrusted');
    assert.equal(ours[1].key, `${pluginId}:hooks/hooks.json:user_prompt_submit:0:1`);
    assert.equal(ours[1].eventName, 'userPromptSubmit');
    assert.equal(ours[1].statusMessage, '克制复杂度');
    assert.equal(ours[1].timeoutSec, 2);
    assert.equal(ours[1].trustStatus, 'untrusted');
    const initialHashes = ours.map((h) => h.currentHash);

    await withLoopbackServer(async ({ baseUrl, requests }) => {
      // I4: Untrusted hooks must not execute.
      await runExec(sb, baseUrl, ['--ephemeral'], '未信任状态检查');
      assert.equal(requests.length, 1);
      const untrustedTexts = requests[0].input.map(itemText);
      assert.ok(untrustedTexts.some((t) => t.includes('未信任状态检查')));
      assert.ok(!untrustedTexts.includes(REPRO_RULE), 'Untrusted repro hook must not run');
      assert.ok(!untrustedTexts.includes(SIMPLE_RULE), 'Untrusted simple hook must not run');

      // E1-E3: Multi-turn injection, order, and prompt-cache prefix stability.
      const t1 = await runExec(sb, baseUrl, ['--dangerously-bypass-hook-trust'], '请解释这个函数。');
      assert.ok(t1.threadId, 'Expected thread_id from turn 1');
      assert.equal(requests.length, 2);
      const req1 = requests[1];
      const tail1 = req1.input.slice(-3);
      assert.equal(tail1[0].role, 'user');
      assert.equal(itemText(tail1[0]), '请解释这个函数。');
      assert.equal(tail1[1].role, 'developer');
      assert.equal(itemText(tail1[1]), REPRO_RULE);
      assert.equal(tail1[2].role, 'developer');
      assert.equal(itemText(tail1[2]), SIMPLE_RULE);

      await runExec(
        sb,
        baseUrl,
        ['resume', t1.threadId, '--dangerously-bypass-hook-trust'],
        '这里可能有 bug，帮我看看。',
      );
      assert.equal(requests.length, 3);
      const req2 = requests[2];
      assert.deepEqual(
        normalizeVisible(req2.input.slice(0, req1.input.length)),
        normalizeVisible(req1.input),
        'Turn 2 must preserve Turn 1 prompt prefix exactly',
      );
      if (req1.prompt_cache_key) {
        assert.equal(req2.prompt_cache_key, req1.prompt_cache_key, 'prompt_cache_key should remain stable');
      }
      const tail2 = req2.input.slice(-3);
      assert.equal(tail2[0].role, 'user');
      assert.equal(itemText(tail2[0]), '这里可能有 bug，帮我看看。');
      assert.equal(tail2[1].role, 'developer');
      assert.equal(itemText(tail2[1]), REPRO_RULE);
      assert.equal(tail2[2].role, 'developer');
      assert.equal(itemText(tail2[2]), SIMPLE_RULE);
    });

    // I6 & E5: Fingerprint update & fail-open when Hook 0 fails.
    const hooksPath = path.join(spacedRepo, 'plugins', 'workless', 'hooks', 'hooks.json');
    const brokenCfg = JSON.parse(fs.readFileSync(hooksPath, 'utf8'));
    brokenCfg.hooks.UserPromptSubmit[0].hooks[0].command = 'nonexistent-workless-hook-bin-404';
    fs.writeFileSync(hooksPath, JSON.stringify(brokenCfg, null, 2));
    codexJson(sb, ['plugin', 'add', pluginId]);
    const list2 = await listHooks(sb);
    const updated = list2.hooks.filter((h) => h.pluginId === pluginId).sort((a, b) => a.displayOrder - b.displayOrder);
    assert.notEqual(updated[0].currentHash, initialHashes[0], 'Hook 0 hash must change on update');
    assert.notEqual(updated[1].currentHash, initialHashes[1], 'Hook 1 shares plugin content fingerprint');

    await withLoopbackServer(async ({ baseUrl, requests }) => {
      await runExec(sb, baseUrl, ['--ephemeral', '--dangerously-bypass-hook-trust'], '故障兜底测试');
      assert.equal(requests.length, 1);
      const texts = requests[0].input.map(itemText);
      assert.ok(texts.some((t) => t.includes('故障兜底测试')), 'User prompt must still reach model');
      assert.ok(!texts.includes(REPRO_RULE), 'Broken Hook 0 should not inject');
      assert.ok(texts.includes(SIMPLE_RULE), 'Healthy Hook 1 must still inject');
    });

    // I7: Clean uninstall
    codexJson(sb, ['plugin', 'remove', pluginId]);
    codexJson(sb, ['plugin', 'marketplace', 'remove', marketName]);
    const list3 = await listHooks(sb);
    assert.equal(list3.hooks.filter((h) => h.pluginId === pluginId).length, 0, 'Hooks must be removed after uninstall');
  } finally {
    sb.cleanup();
  }
}

function percentile(sorted, p) {
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(1));
}

function runShellHook(cmd) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, { shell: true, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let err = '';
    child.stdin.end('{"hook_event_name":"UserPromptSubmit","prompt":"bench"}');
    child.stdout.resume();
    child.stderr.setEncoding('utf8').on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`hook exited ${code}: ${err.trim()}`))));
  });
}

async function benchHooks(runs = 30) {
  const pluginDir = path.join(repoRoot, 'plugins', 'workless');
  const cmdRepro = `node "${pluginDir}/hooks/inject.mjs" repro`;
  const cmdSimple = `node "${pluginDir}/hooks/inject.mjs" simple`;

  // Warmup
  for (let i = 0; i < 3; i++) await Promise.all([runShellHook(cmdRepro), runShellHook(cmdSimple)]);

  const measure = async (fn) => {
    const samples = [];
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      await fn();
      samples.push(performance.now() - t0);
    }
    samples.sort((a, b) => a - b);
    return { runs, p50Ms: percentile(samples, 50), p95Ms: percentile(samples, 95), maxMs: Number(samples.at(-1).toFixed(1)) };
  };

  const single = await measure(() => runShellHook(cmdRepro));
  const dual = await measure(() => Promise.all([runShellHook(cmdRepro), runShellHook(cmdSimple)]));
  return { single, dual };
}

const doBench = process.argv.includes('--bench');
await verifyPrimary();
const summary = { ok: true, pluginId, verified: ['install-spaced-path', 'hooks-list', 'untrusted-noop', 'multi-turn-order-and-prefix', 'fingerprint-and-fail-open', 'uninstall'] };
if (doBench) summary.shellNodeBench = await benchHooks(30);
console.log(JSON.stringify(summary, null, 2));
