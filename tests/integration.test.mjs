import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { watch } from 'node:fs';
import { createServer } from 'node:http';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { bindingBytes, boundedFile, digest, root, run, settingsBytes, validatePolicy } from '../src/runtime.mjs';

const kujo = process.env.KUJO_BIN || spawnSync('/bin/sh', ['-c', 'command -v kujo'], { encoding: 'utf8' }).stdout.trim();
const canonicalEval = await realpath(process.env.KUJO_EVAL || join(root, '..', 'eval'));
const cli = join(root, 'src/cli.mjs');
const nativeSpec = '.kiro/specs/pricing';

async function fixture(t, setup = []) {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'kujo-kiro-')));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const workspace = join(dir, 'workspace');
  const state = join(dir, 'state');
  await cp(join(root, 'examples/pricing'), workspace, { recursive: true });
  await mkdir(state, { mode: 0o700 });
  const args = ['--workspace', workspace, '--state-directory', state];
  const command = (...extra) => spawnSync(process.execPath, [cli, ...extra], { encoding: 'utf8' });
  const install = (...extra) => command('install', ...args, ...extra);
  const result = install('--kujo', kujo, '--eval', canonicalEval, ...setup);
  assert.equal(result.status, 0, result.stderr);
  const { binding, evidence } = JSON.parse(result.stdout);
  const execute = (operation, extra = []) => {
    const result = command(operation, '--binding', binding, '--spec', 'pricing', ...extra);
    assert.equal(result.stderr, '');
    return JSON.parse(result.stdout);
  };
  return { workspace, state, binding, evidence, execute, install, uninstall: () => command('uninstall', ...args) };
}

async function bind(ctx, entries) {
  const { requirements } = ctx.execute('status');
  const criteria = Object.fromEntries(requirements.flatMap(row => row.criteria.map(item => [item.id, item.binding_sha256])));
  const pricing = Object.fromEntries(Object.entries(entries)
    .map(([id, entry]) => [id, { ...entry, binding_sha256: criteria[id] }]));
  const policy = join(ctx.state, 'policy.json');
  await writeFile(policy, JSON.stringify({ pricing }), { mode: 0o600 });
  const result = ctx.install('--policy', policy);
  assert.equal(result.status, 0, result.stderr);
}

const price = { kind: 'file_sha256', path: 'output/price.txt', expected: digest('USD 60\n') };
const status = ctx => ctx.execute('status').requirements;

test('reads native requirements and links design decisions and tasks using source lines', async t => {
  const ctx = await fixture(t);
  const rows = status(ctx);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].criteria[0].line, 9);
  assert.equal(rows[0].criteria[0].id, '1.1');
  assert.equal(rows[0].criteria[0].text, undefined);
  assert.equal(rows[0].design[0].line, 3);
  assert.equal(rows[0].tasks[0].checked, true);
  assert.equal(rows[0].status, 'implemented_unverified');
  assert.equal(rows[2].ambiguous_criteria, true);
});

test('canonical Eval proves only a reviewed criterion, and stores an inspectable receipt', async t => {
  const ctx = await fixture(t);
  await bind(ctx, { '1.1': price, '2.1': { kind: 'executable_test' }, '2.2': { kind: 'human_review' } });
  const plan = ctx.execute('contract');
  assert.deepEqual(plan.eval.tests, [{ check: 'file_sha256', name: '1.1', params: { expected: price.expected, path: price.path } }]);
  const receipt = ctx.execute('verify');
  assert.equal(receipt.record.requirements[0].results['1.1'], 'passed');
  assert.equal(receipt.sha256, digest(JSON.stringify(receipt.record)));
  assert.equal(receipt.record.checks[0].observed_sha256, price.expected);
  assert.deepEqual(status(ctx).map(row => row.status), ['verified', 'awaiting_approval', 'unimplemented']);
  assert.equal(ctx.execute('verify').code, 'no_checks');
  assert.deepEqual(ctx.execute('evidence', ['--id', receipt.record.id]), receipt);
  const result = ctx.execute('hook-check');
  assert.equal(result.source, 'kiro_hook_observation');
  assert.equal(result.states.verified, 1);
});

test('shared Eval inputs keep distinct criterion outcomes and receipt entries', async t => {
  const ctx = await fixture(t);
  await bind(ctx, { '1.1': price, '2.1': price, '2.2': { ...price, expected: digest('USD 75\n') } });
  const receipt = ctx.execute('verify');
  assert.deepEqual(receipt.record.checks.map(check => check.id), ['1.1', '2.1', '2.2']);
  assert.deepEqual(receipt.record.requirements.map(row => row.results), [
    { '1.1': 'passed' }, { '2.1': 'passed', '2.2': 'failed' },
  ]);
  assert.ok(receipt.record.checks.every(check => check.observed_sha256 === price.expected));
});

test('distinct verification batches preserve criterion order and mixed outcomes', async t => {
  const ctx = await fixture(t);
  const file = join(ctx.workspace, nativeSpec, 'requirements.md');
  await writeFile(file, '### Requirement 1: Review results\n\n**Acceptance Criteria**\n\n' +
    Array.from({ length: 10 }, (_, index) => `${index + 1}. Check artifact.\n`).join(''));
  const entries = {};
  for (let index = 1; index <= 10; index++) {
    const path = 'output/part-' + (index === 10 ? 1 : index) + '.txt';
    if (index < 9) await writeFile(join(ctx.workspace, path), 'USD 60\n');
    entries['1.' + index] = { ...price, path, expected: index === 10 ? digest('USD 75\n') : price.expected };
  }
  await bind(ctx, entries);
  const { record } = ctx.execute('verify');
  assert.deepEqual(record.checks.map(check => check.id), Object.keys(entries));
  assert.deepEqual(record.requirements[0].results, {
    '1.1': 'passed', '1.2': 'passed', '1.3': 'passed', '1.4': 'passed', '1.5': 'passed',
    '1.6': 'passed', '1.7': 'passed', '1.8': 'passed', '1.9': 'blocked', '1.10': 'failed',
  });
});

test('a failed Eval batch leaves no partial receipt and can be retried', async t => {
  const ctx = await fixture(t);
  await writeFile(join(ctx.workspace, nativeSpec, 'requirements.md'),
    '### Requirement 1: Review results\n\n**Acceptance Criteria**\n\n' +
    Array.from({ length: 8 }, (_, index) => `${index + 1}. Check artifact.\n`).join(''));
  const entries = {};
  for (let index = 1; index <= 8; index++) {
    const path = 'output/fail-' + index + '.txt';
    await writeFile(join(ctx.workspace, path), 'USD 60\n');
    entries['1.' + index] = { ...price, path };
  }
  await bind(ctx, entries);
  const launcher = join(ctx.state, 'eval-fixture.mjs');
  await writeFile(launcher, '#!' + process.execPath + '\n' +
    'import { spawnSync } from "node:child_process";\n' +
    'import { readFileSync } from "node:fs";\n' +
    'const args = process.argv.slice(2); const input = readFileSync(0);\n' +
    'if (args.some(arg => arg.endsWith("/evaluate.kujo")) && JSON.parse(input).some(check => check.name === "1.1")) process.exit(1);\n' +
    'const result = spawnSync(' + JSON.stringify(kujo) + ', args, { input, stdio: ["pipe", "inherit", "inherit"] });\n' +
    'process.exitCode = result.status ?? 1;\n', { mode: 0o700 });
  assert.equal(ctx.install('--kujo', launcher).status, 0);
  assert.equal(ctx.execute('verify').message, 'Kujo worker failed.');
  assert.deepEqual(await readdir(ctx.evidence), []);
  assert.equal(ctx.install('--kujo', kujo).status, 0);
  assert.equal(ctx.execute('verify').record.checks.length, 8);
});

test('the final observation refuses to publish after a spec or artifact changes during verification', async t => {
  const ctx = await fixture(t);
  await bind(ctx, { '1.1': price });
  const flag = join(ctx.state, 'edit-on-eval.txt');
  const launcher = join(ctx.state, 'kujo-fixture.mjs');
  await writeFile(launcher, '#!' + process.execPath + '\n' +
    'import { spawnSync } from "node:child_process";\n' +
    'import { readFileSync, appendFileSync } from "node:fs";\n' +
    'const args = process.argv.slice(2);\n' +
    'const result = spawnSync(' + JSON.stringify(kujo) + ', args, { stdio: "inherit" });\n' +
    'if (result.status === 0 && args.some(arg => arg.endsWith("/evaluate.kujo"))) {\n' +
    '  const file = readFileSync(' + JSON.stringify(flag) + ', "utf8");\n' +
    '  if (file) appendFileSync(file, "\\nchanged\\n");\n' +
    '}\nprocess.exitCode = result.status ?? 1;\n', { mode: 0o700 });
  assert.equal(ctx.install('--kujo', launcher).status, 0);
  for (const target of [join(ctx.workspace, price.path), join(ctx.workspace, nativeSpec, 'design.md')]) {
    const original = await readFile(target);
    await writeFile(flag, target);
    assert.equal(ctx.execute('verify').code, 'inputs_changed');
    assert.deepEqual(await readdir(ctx.evidence), []);
    await writeFile(target, original);
  }
  await writeFile(flag, '');
  assert.equal(ctx.execute('verify').record.requirements[0].results['1.1'], 'passed');
});

test('indexed spec links preserve input order and collapse duplicate references within a link', async t => {
  const ctx = await fixture(t);
  await writeFile(join(ctx.workspace, nativeSpec, 'design.md'),
    '# First\n_Requirements: 1, 1.1, 1.1_\n\n```md\n# Ignored\n_Requirements: 1_\n```\n\n# Second\n_Requirements: 1.1_\n');
  await writeFile(join(ctx.workspace, nativeSpec, 'tasks.md'),
    '- [x] 1. First\n_Requirements: 1.1, 1_\n- [ ] 2. Second\n_Requirements: 1_\n');
  const row = status(ctx)[0];
  assert.deepEqual(row.design.map(item => item.line), [1, 9]);
  assert.deepEqual(row.tasks.map(item => item.id), ['1', '2']);
  assert.equal(row.status, 'unimplemented');
});

test('wrong bytes cause failure even when the task checkbox is checked', async t => {
  const ctx = await fixture(t);
  await bind(ctx, { '1.1': price });
  await writeFile(join(ctx.workspace, price.path), 'USD 75\n');
  assert.equal(ctx.execute('verify').record.requirements[0].results['1.1'], 'failed');
  assert.equal(status(ctx)[0].status, 'verification_failed');
  assert.equal(status(ctx)[0].implementation, 'implemented_unverified');
});

test('changed requirement needs operator rebind and preserves unrelated evidence', async t => {
  const ctx = await fixture(t);
  await bind(ctx, { '1.1': price, '2.1': price });
  const first = ctx.execute('verify');
  const path = join(ctx.workspace, nativeSpec, 'requirements.md');
  await writeFile(path, (await readFile(path, 'utf8')).replace('approved price bytes', 'approved decimal price bytes'));
  assert.deepEqual(ctx.execute('status').stale_bindings, ['1.1']);
  assert.deepEqual(status(ctx).slice(0, 2).map(row => row.status), ['verification_stale', 'partially_verified']);
  assert.equal(ctx.execute('verify').code, 'no_checks');
  await bind(ctx, { '1.1': price, '2.1': price });
  const second = ctx.execute('verify');
  assert.deepEqual(second.record.requirements.map(row => row.id), ['1']);
  assert.equal(status(ctx)[1].receipt_id, first.record.id);
});

test('shared design edits invalidate linked evidence, checkbox-only edits preserve it', async t => {
  const ctx = await fixture(t);
  await bind(ctx, { '1.1': price });
  ctx.execute('verify');
  const taskFile = join(ctx.workspace, nativeSpec, 'tasks.md');
  await writeFile(taskFile, (await readFile(taskFile, 'utf8')).replace('[x]', '[ ]'));
  assert.equal(status(ctx)[0].status, 'verified');
  const design = join(ctx.workspace, nativeSpec, 'design.md');
  await writeFile(design, (await readFile(design, 'utf8')) + '\n## Changed\n');
  assert.equal(status(ctx)[0].status, 'verification_stale');
});

test('symlinked spec files and duplicate identifiers fail closed', async t => {
  const ctx = await fixture(t);
  const path = join(ctx.workspace, nativeSpec, 'requirements.md');
  const contents = await readFile(path, 'utf8');
  await writeFile(path, contents + '\n### Requirement 1: Duplicate\n');
  assert.equal(ctx.execute('status').code, 'duplicate_requirement');
  const elsewhere = join(ctx.state, 'outside.md');
  await writeFile(elsewhere, contents);
  await rm(path);
  await symlink(elsewhere, path);
  assert.equal(ctx.execute('status').code, 'spec_read_failed');
  assert.equal(ctx.execute('status', ['--spec', '../pricing']).code, 'invalid_spec');
});

test('missing or symlinked evidence inputs cannot pass a digest check', async t => {
  const ctx = await fixture(t);
  await bind(ctx, { '1.1': price });
  const path = join(ctx.workspace, price.path);
  await rm(path);
  assert.equal(ctx.execute('verify').record.requirements[0].results['1.1'], 'blocked');
  const elsewhere = join(ctx.state, 'outside.txt');
  await writeFile(elsewhere, 'USD 60\n');
  await symlink(elsewhere, path);
  assert.equal(ctx.execute('verify', ['--requirement', '1']).record.requirements[0].results['1.1'], 'blocked');
});

test('unsupported criteria, credentials and paths fail policy admission', () => {
  for (const entry of [
    { ...price, path: '../price' }, { ...price, path: 'notes/secret.txt' },
    { ...price, path: '.git/config' }, { ...price, path: 'a;do-something' },
    { ...price, path: 'notes/private.pem' }, { kind: 'shell', command: 'echo hi' },
  ]) {
    assert.throws(() => validatePolicy({ pricing: { '1.1': { ...entry, binding_sha256: 'a'.repeat(64) } } }));
  }
});

test('installer is idempotent, preserves unrelated MCP, and refuses edited registration', async t => {
  const ctx = await fixture(t, ['--steering', 'verification', '--hook', 'PreTaskExecution,PostFileSave', '--spec', 'pricing']);
  const path = join(ctx.workspace, '.kiro/settings/mcp.json');
  const doc = JSON.parse(await readFile(path));
  doc.mcpServers.existing = { command: 'other' };
  await writeFile(path, JSON.stringify(doc));
  assert.equal(ctx.install().status, 0);
  assert.equal(ctx.install().status, 0);
  const installed = JSON.parse(await readFile(path));
  assert.deepEqual(installed.mcpServers.existing, { command: 'other' });
  assert.equal(installed.mcpServers['kujo-kiro'].autoApprove, undefined);
  installed.mcpServers['kujo-kiro'].args.push('foreign');
  await writeFile(path, JSON.stringify(installed));
  assert.equal(ctx.install().status, 1);
  assert.equal(ctx.uninstall().status, 1);
  assert.deepEqual(JSON.parse(await readFile(path)), installed);
  assert.equal(ctx.execute('status').code, 'binding_disabled');
});

test('oversized formatted bindings and MCP settings leave existing registrations usable', async t => {
  const ctx = await fixture(t);
  const configPath = join(ctx.workspace, '.kiro/settings/mcp.json');
  const bindingBefore = await readFile(ctx.binding);
  const document = JSON.parse(await readFile(configPath));
  const policyPath = join(ctx.state, 'large-policy.json');
  const policy = Object.fromEntries(Array.from({ length: 128 }, (_, index) => [
    'spec-' + String(index).padStart(3, '0') + 's'.repeat(52),
    { '1.1': { ...price, path: 'output/' + 'p'.repeat(190), binding_sha256: 'b'.repeat(64) } },
  ]));
  const rawPolicy = JSON.stringify(policy);
  assert.ok(Buffer.byteLength(rawPolicy) < bindingBytes);
  await writeFile(policyPath, rawPolicy, { mode: 0o600 });
  const rejected = ctx.install('--policy', policyPath);
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /Workspace binding exceeds 64 KiB/);
  assert.deepEqual(await readFile(ctx.binding), bindingBefore);
  document.mcpServers.user = { command: 'user', args: ['x'.repeat(settingsBytes - 500)] };
  const mcpBefore = Buffer.from(JSON.stringify(document));
  assert.ok(mcpBefore.length < settingsBytes);
  await writeFile(configPath, mcpBefore);
  const connector = join(ctx.state, 'software-factory');
  await mkdir(join(connector, 'bin'), { recursive: true });
  await writeFile(join(connector, 'bin/software-factory.mjs'), '');
  const update = ctx.install('--software-factory', connector);
  assert.equal(update.status, 1);
  assert.match(update.stderr, /MCP configuration exceeds 128 KiB/);
  assert.deepEqual(await readFile(configPath), mcpBefore);
  assert.deepEqual(await readFile(ctx.binding), bindingBefore);
  assert.equal(ctx.execute('doctor').ok, true);
});

test('uninstallation revokes the live binding and preserves evidence plus modified steering', async t => {
  const ctx = await fixture(t, ['--steering', 'verification,accountability']);
  await bind(ctx, { '1.1': price });
  const result = ctx.execute('verify');
  const changed = join(ctx.workspace, '.kiro/steering/kujo-verification.md');
  await writeFile(changed, 'user edited');
  assert.equal(ctx.uninstall().status, 0);
  assert.equal(ctx.execute('status').code, 'binding_disabled');
  assert.equal(await readFile(changed, 'utf8'), 'user edited');
  await assert.rejects(readFile(join(ctx.workspace, '.kiro/steering/kujo-accountability.md')), { code: 'ENOENT' });
  const path = join(ctx.evidence, result.record.id + '.json');
  assert.equal(JSON.parse(await readFile(path)).sha256, result.sha256);
});

test('refuses tampered receipts and preserves recoverability', async t => {
  const ctx = await fixture(t);
  await bind(ctx, { '1.1': price });
  const { record } = ctx.execute('verify');
  const path = join(ctx.evidence, record.id + '.json');
  const original = await readFile(path);
  await writeFile(path, original.toString().replace('passed', 'failed'));
  assert.equal(ctx.execute('evidence', ['--id', record.id]).message, 'Evidence digest mismatch.');
  await writeFile(path, original);
  assert.equal(status(ctx)[0].status, 'verified');
});

test('active verification lock makes a colliding run return busy', async t => {
  const ctx = await fixture(t);
  await bind(ctx, { '1.1': price });
  const lock = join(ctx.evidence, '..', 'verify.lock');
  await mkdir(lock);
  assert.equal(ctx.execute('verify').code, 'verification_busy');
  await rm(lock, { recursive: true });
  assert.equal(ctx.execute('verify').record.requirements[0].results['1.1'], 'passed');
});

test('configuration lock serializes final verification publication', async t => {
  const ctx = await fixture(t);
  await bind(ctx, { '1.1': price });
  const lock = join(ctx.evidence, '..', 'configure.lock');
  await mkdir(lock);
  assert.equal(ctx.execute('verify').code, 'binding_changed');
  assert.deepEqual(await readdir(ctx.evidence), []);
  await rm(lock, { recursive: true });
  assert.equal(ctx.execute('verify').record.requirements[0].results['1.1'], 'passed');
});

test('hot service checks a runtime again after its binary changes', async t => {
  const ctx = await fixture(t);
  const path = join(ctx.state, 'kujo-wrapper');
  await writeFile(path, '#!/bin/sh\nprintf "%s\\n" "kujo 1.10.0"\n', { mode: 0o700 });
  assert.equal(ctx.install('--kujo', path).status, 0);
  const { service } = await import('../src/workspace.mjs');
  const call = service(ctx.binding);
  assert.equal((await call('doctor', {})).ok, true);
  const replacement = join(ctx.state, 'replacement');
  await writeFile(replacement, '#!/bin/sh\nprintf "%s\\n" "kujo 0.0.0"\n', { mode: 0o700 });
  await rename(replacement, path);
  await assert.rejects(call('doctor', {}), /Install Kujo 1.10.0/);
});

test('bounded file reads do not retain the configured limit for small files', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'kujo-kiro-read-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'small.txt');
  await writeFile(path, 'abc', { mode: 0o600 });
  const read = await boundedFile(path, 4 * 1024 * 1024, true);
  assert.equal(read.toString(), 'abc');
  assert.ok(read.buffer.byteLength < 16384);
  await assert.rejects(boundedFile(path, 2), /unsafe or too large/);
  await writeFile(path, '');
  assert.equal((await boundedFile(path, 0)).length, 0);
});

test('verification reuse remains correct across concurrent workers and CLI validates requirement IDs', async t => {
  const ctx = await fixture(t);
  await bind(ctx, { '1.1': price });
  const { service } = await import('../src/workspace.mjs');
  const a = service(ctx.binding);
  const b = service(ctx.binding);
  const input = { spec: 'pricing' };
  const output = await Promise.all([a('verify', input), b('verify', input)]);
  assert.equal(output.filter(result => result.record).length, 1);
  assert.ok(output.some(result => ['verification_busy', 'no_checks'].includes(result.code)));
  assert.equal((await b('verify', input)).code, 'no_checks');
  assert.equal(ctx.execute('status', ['--requirement', 'bad']).code, 'invalid_requirement');
});

test('worker deadlines and cancellation terminate pending commands', async () => {
  const args = ['-e', 'setInterval(() => {}, 1000)'];
  await assert.rejects(run(process.execPath, args, undefined, { timeout: 20 }), /timed out/);
  const controller = new AbortController();
  const pending = run(process.execPath, args, undefined, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError', message: 'Cancelled.' });
  await assert.rejects(run(process.execPath, ['-e', 'process.kill(process.pid, "SIGTERM")'], undefined,
    { captureExit: true }), /Kujo worker failed/);
});

test('MCP registers bounded tools, structured results, profiles and validates arguments', async t => {
  const ctx = await fixture(t);
  const child = spawn(process.execPath, [join(root, 'src/mcp.mjs'), ctx.binding]);
  t.after(() => child.kill());
  const lines = createInterface({ input: child.stdout });
  let index = 0;
  async function request(method, params = {}) {
    const reply = once(lines, 'line');
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++index, method, params }) + '\n');
    return JSON.parse((await reply)[0]);
  }
  const initialized = await request('initialize', { protocolVersion: '2025-11-25', capabilities: {} });
  assert.equal(initialized.result.serverInfo.name, 'kujo-kiro');
  const list = await request('tools/list');
  assert.equal(list.result.tools.length, 6);
  assert.ok(!list.result.tools.some(item => item.name === 'kujo_spec_verify'));
  const doctor = await request('tools/call', { name: 'kujo_doctor' });
  assert.equal(doctor.result.structuredContent.ok, true);
  const malformed = await request('tools/call', { name: 'kujo_doctor', arguments: null });
  assert.equal(malformed.error.code, -32602);
  const malformedUtf8 = once(lines, 'line');
  child.stdin.write(Buffer.concat([Buffer.from('{"jsonrpc":"2.0","id":6,"method":"'), Buffer.from([255]), Buffer.from('"}\n')]));
  assert.equal(JSON.parse((await malformedUtf8)[0]).error.code, -32700);
  const oversized = once(lines, 'line');
  child.stdin.write('a'.repeat(32768));
  child.stdin.write('z\n');
  assert.equal(JSON.parse((await oversized)[0]).error.code, -32600);
  const repeated = await request('initialize', { protocolVersion: '2025-11-25', capabilities: {} });
  assert.equal(repeated.error.code, -32600);
  const replies = new Promise(resolve => {
    const entries = [];
    const receive = line => {
      entries.push(JSON.parse(line));
      if (entries.length === 2) {
        lines.off('line', receive);
        resolve(entries);
      }
    };
    lines.on('line', receive);
  });
  const raw = JSON.stringify({ jsonrpc: '2.0', id: 'duplicate-check', method: 'tools/list' }) + '\n';
  child.stdin.write(raw + raw);
  const duplicate = await replies;
  assert.equal(duplicate.find(reply => reply.id === null)?.error.code, -32600);
  assert.ok(duplicate.find(reply => reply.id === 'duplicate-check')?.result.tools);
  const discovery = await request('tools/call', { name: 'kujo_catalog_discover', arguments: { kind: 'factory' } });
  assert.equal(discovery.result.structuredContent.total, 5);
  const inspection = await request('tools/call', { name: 'kujo_catalog_inspect', arguments: { id: 'kujo.patchbrief.changes.summarize' } });
  assert.ok(inspection.result.structuredContent.entry.input_schema);
  const injection = await request('tools/call', { name: 'kujo_spec_status', arguments: { spec: '../pricing' } });
  assert.equal(injection.error.code, -32602);
  await bind(ctx, { '1.1': price });
  assert.equal((await request('tools/list')).result.tools.length, 7);
  child.stdin.end();
});

test('catalog pagination preserves totals and cached results follow the installed files', async t => {
  const ctx = await fixture(t);
  const checkout = join(ctx.state, 'checkout');
  await mkdir(checkout);
  await cp(join(root, 'src'), join(checkout, 'src'), { recursive: true });
  await cp(join(root, 'manifests'), join(checkout, 'manifests'), { recursive: true });
  const { service } = await import(pathToFileURL(join(checkout, 'src/workspace.mjs')));
  const call = service(ctx.binding);
  const input = { query: '', kind: '', offset: 0 };
  const first = await call('discover', input);
  assert.equal(first.entries.length, 20);
  assert.equal(first.next_offset, 20);
  const end = await call('discover', { ...input, offset: first.total - 1 });
  assert.equal(end.entries.length, 1);
  assert.equal(end.next_offset, null);
  const empty = await call('discover', { ...input, offset: first.total + 1 });
  assert.deepEqual(empty.entries, []);
  assert.equal(empty.total, first.total);
  const actual = first.entries[0].title;
  first.entries[0].title = 'caller mutation';
  assert.equal((await call('discover', input)).entries[0].title, actual);
  const manifest = join(checkout, 'manifests/catalog.json');
  const rows = JSON.parse(await readFile(manifest));
  rows[0].title = 'Updated catalog title';
  const replacement = join(ctx.state, 'replacement.json');
  await writeFile(replacement, JSON.stringify(rows));
  await rename(replacement, manifest);
  assert.equal((await call('discover', input)).entries[0].title, rows[0].title);
  const moved = join(ctx.state, 'redirected.json');
  await rename(manifest, moved);
  await symlink(moved, manifest);
  await assert.rejects(call('discover', input));
});

test('status reads older receipt batches and fails closed on tampering', async t => {
  const ctx = await fixture(t);
  await bind(ctx, { '1.1': price });
  const latest = ctx.execute('verify').record;
  const time = Number(latest.id.slice(0, 13));
  for (let index = 1; index <= 10; index++) {
    const id = `${time - index}-${latest.id.slice(14)}`;
    const record = { ...latest, id };
    await writeFile(join(ctx.evidence, id + '.json'), JSON.stringify({
      record, sha256: index === 10 ? 'broken' : digest(JSON.stringify(record)),
    }), { mode: 0o600 });
  }
  assert.equal(ctx.execute('status').message, 'Evidence digest mismatch.');
  assert.equal(ctx.execute('status', ['--spec', 'missing']).code, 'spec_read_failed');
});

test('inventory accounts for every historical Hermes ID and canonical variants', async () => {
  const matrix = JSON.parse(await readFile(join(root, 'manifests/abilities.json')));
  const catalog = JSON.parse(await readFile(join(root, 'manifests/catalog.json')));
  const keys = new Set(matrix.abilities.map(entry => entry.id));
  assert.equal(keys.size, matrix.abilities.length);
  assert.equal(matrix.abilities.length, matrix.counts.ability);
  assert.equal(matrix.abilities.filter(entry => entry.hermes_baseline).length, matrix.hermes_reference);
  assert.ok(matrix.abilities.every(entry => entry.kiro && entry.source_variants.length));
  for (const [kind, count] of Object.entries(matrix.counts)) {
    assert.equal(catalog.filter(entry => entry.kind === kind).length, count);
  }
});

test('local Kujo Spec export preserves acceptance IDs and refuses ambiguous criteria', async t => {
  const ctx = await fixture(t);
  assert.equal(ctx.execute('export-spec').code, 'manual_translation_required');
  const source = join(ctx.workspace, nativeSpec, 'requirements.md');
  await writeFile(source, (await readFile(source, 'utf8')).replace(
    '- Responses should be fast enough during peak usage.',
    '1. The p95 response time shall be below 100 ms in the agreed load fixture.'));
  const exported = ctx.execute('export-spec');
  assert.equal(exported.status, 'draft');
  const factory = ctx.execute('factory-draft');
  assert.equal(factory.schema, 'kujo.factory.mission-input/v1');
  assert.equal(factory.type, 'idea-to-specification');
  assert.match(factory.mission, /\[3\.1\]/);
  assert.equal(exported.acceptance_criteria.length, 4);
  assert.match(exported.acceptance_criteria[3], /^\[3\.1\] The p95 response time/);
  assert.deepEqual(exported.likely_files, ['requirements.md', 'design.md', 'tasks.md'].map(name => nativeSpec + '/' + name));
});

test('Kiro hook only emits observed state counts and cannot recurse through evidence writes', async t => {
  const ctx = await fixture(t, ['--hook', 'PostFileSave', '--spec', 'pricing']);
  const { hooks } = JSON.parse(await readFile(join(ctx.workspace, '.kiro/hooks/kujo-postfilesave.json')));
  const hook = hooks[0];
  assert.equal(hook.timeout, 12);
  assert.equal(hook.action.type, 'command');
  assert.match('.kiro/specs/pricing/tasks.md', new RegExp(hook.matcher));
  assert.doesNotMatch('.kujo-kiro/evidence/file.json', new RegExp(hook.matcher));
  const output = spawnSync('/bin/sh', ['-c', hook.action.command], { cwd: ctx.workspace, encoding: 'utf8' });
  assert.equal(output.status, 0, output.stderr);
  assert.deepEqual(JSON.parse(output.stdout), {
    spec: 'pricing', source: 'kiro_hook_observation', states: { implemented_unverified: 1, unimplemented: 2 },
  });
});

test('rejects dirty Eval sources and version mismatches before registration', async t => {
  const ctx = await fixture(t);
  const fake = join(ctx.state, 'kujo');
  await writeFile(fake, '#!/bin/sh\necho kujo 0.0.0\n', { mode: 0o700 });
  assert.equal(ctx.install('--kujo', fake).status, 1);
  const evalCopy = join(ctx.state, 'eval');
  await mkdir(join(evalCopy, 'src'), { recursive: true });
  await cp(join(canonicalEval, 'src/checks.kujo'), join(evalCopy, 'src/checks.kujo'));
  await writeFile(join(evalCopy, 'src/common.kujo'), 'changed');
  assert.equal(ctx.install('--eval', evalCopy).status, 1);
  assert.equal(ctx.execute('doctor').ok, true);
});

test('installer can register the unmodified upstream Grok Build launcher separately', async t => {
  const ctx = await fixture(t);
  const gateway = join(ctx.state, 'kujo-cursor');
  await writeFile(gateway, '#!/bin/sh\nexit 0\n', { mode: 0o700 });
  assert.equal(ctx.install('--review-gateway', gateway).status, 0);
  const configPath = join(ctx.workspace, '.kiro/settings/mcp.json');
  const config = JSON.parse(await readFile(configPath));
  assert.deepEqual(config.mcpServers['kujo-review'].args, ['mcp', '--workspace', ctx.workspace]);
  assert.equal(config.mcpServers['kujo-review'].autoApprove, undefined);
  assert.equal(ctx.uninstall().status, 0);
  assert.equal(JSON.parse(await readFile(configPath)).mcpServers['kujo-review'], undefined);
});
test('canonical Ability profiles enforce approval and call canonical Dispatch, Workcell, and RunLedger', async t => {
  const { binding: loadBinding } = await import('../src/workspace.mjs');
  const { executeAbility } = await import('../src/ability.mjs');
  const sources = process.env.KUJO_ABILITY_SOURCES || join(root, '..');
  const adapter = process.env.KUJO_CMD_ADAPTER || join(sources, 'kujo-cmd');
  for (const item of [join(adapter, 'catalog/abilities.json'), join(sources, 'dispatch/dispatch.kujo'),
    join(sources, 'workcell/workcell.json'), join(sources, 'runledger/runledger.kujo')]) {
    if (!(await realpath(item).catch(() => null))) return t.skip('Canonical Ability source fixtures are unavailable.');
  }
  const ctx = await fixture(t, ['--ability-profile', 'full', '--ability-adapter', adapter, '--ability-sources', sources]);
  const git = (...args) => {
    const result = spawnSync('git', ['-C', ctx.workspace, ...args], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  };
  git('init', '-q');
  await cp(join(sources, 'dispatch/examples/workflows/custom-review.json'), join(ctx.workspace, 'workflow.json'));
  await cp(join(sources, 'workcell/workcell.json'), join(ctx.workspace, 'workcell.json'));
  git('add', 'workflow.json', 'workcell.json', '.kiro/specs', 'output');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'Fixture');
  const config = await loadBinding(ctx.binding);
  const invoke = (action, input) => executeAbility(config, action, input);
  const listed = await invoke('list', {});
  assert.equal(listed.profile, 'full');
  assert.equal(listed.abilities.length + listed.unavailable.length, 89);
  const call = (id, input, invocation = 'fixture') => ({ request: { id, invocation, input }, surface: 'mcp' });
  for (const [id, input] of [['kujo.dispatch.workflow.validate', { workflow_file: 'workflow.json' }],
    ['kujo.workcell.definition.inspect', { file: 'workcell.json' }]]) {
    const outcome = await invoke('execute', call(id, input));
    assert.equal(outcome.ok, true, JSON.stringify(outcome));
    assert.equal(outcome.receipt.host, 'kiro');
    assert.equal((await invoke('receipt', { id: outcome.receipt.receipt_id })).receipt.status, 'succeeded');
  }
  const manifest = join(sources, 'mcp/tests/fixtures/mcp-core-valid-manifest.json');
  if (await realpath(join(sources, 'ability/ability.kujo')).catch(() => null) &&
      await realpath(manifest).catch(() => null)) {
    const profile = await invoke('execute', call('kujo.mcp.repository.profile', {}));
    assert.equal(profile.ok, true, JSON.stringify(profile));
    assert.ok(profile.result.files_scanned > 0);
    await cp(manifest, join(ctx.workspace, 'mcp-manifest.json'));
    const validated = await invoke('execute', call('kujo.mcp.manifest.validate', { manifest: 'mcp-manifest.json' }));
    assert.equal(validated.ok, true, JSON.stringify(validated));
    assert.equal(validated.result.passed, true, JSON.stringify(validated));
    assert.equal((await invoke('execute', call('kujo.mcp.manifest.validate', { manifest: '../mcp-manifest.json' }))).ok, false);
  }
  assert.equal(ctx.install('--workcell-docker-socket', join(ctx.workspace, 'workcell.json')).status, 1);
  const runtime = await invoke('execute', call('kujo.runtime.version.inspect', {}));
  assert.equal(runtime.result.runtime_version, '1.10.0');
  await writeFile(join(ctx.workspace, 'pricing.kujo'), 'print(60)\n');
  const checked = await invoke('execute', call('kujo.runtime.source.check', { file: 'pricing.kujo' }));
  assert.equal(checked.ok, true, JSON.stringify(checked));
  const request = call('kujo.runledger.runs.start', {
    provider: 'fixture', model: 'fixture', task: 'Kiro check', prompt_file: 'output/price.txt',
  }, 'ledger-fixture');
  const planned = await invoke('plan', request);
  assert.equal(planned.plan.approval_required, true);
  assert.equal(planned.plan.input, undefined);
  assert.equal(planned.plan.input_files_sha256.prompt_file, digest('USD 60\n'));
  const actual = { ...request, planDigest: planned.plan.plan_digest };
  assert.equal((await invoke('execute', actual)).code, 'ability_approval_required');
  const approval = await invoke('approve', actual);
  assert.ok(approval.approval_id);
  await writeFile(join(ctx.workspace, 'output/price.txt'), 'changed');
  assert.equal((await invoke('execute', { ...actual, approvalId: approval.approval_id })).code, 'ability_plan_changed');
  await writeFile(join(ctx.workspace, 'output/price.txt'), 'USD 60\n');
  const executed = await invoke('execute', { ...actual, approvalId: approval.approval_id });
  assert.equal(executed.ok, true, JSON.stringify(executed));
  assert.equal(executed.receipt.approval_state, 'consumed');
  assert.equal((await invoke('execute', { ...actual, approvalId: approval.approval_id })).replayed, true);
  const runledgerId = executed.result.run_id;
  assert.ok(runledgerId);
  const ledgerRecord = join(ctx.workspace, '.runledger', 'runs', runledgerId + '.json');
  const originalRecord = await readFile(ledgerRecord, 'utf8');
  const link = call('kujo.opencode.runledger.correlate', {
    run_id: runledgerId, eval_run_id: 'fixture-eval',
  }, 'link-ledger-evidence');
  assert.equal((await invoke('plan', call('kujo.opencode.runledger.correlate', { run_id: runledgerId }))).ok, false);
  const linkPlan = await invoke('plan', link);
  assert.equal(linkPlan.plan.input_files_sha256.runledger_record, digest(originalRecord));
  const linkRequest = { ...link, planDigest: linkPlan.plan.plan_digest };
  const linkApproval = await invoke('approve', linkRequest);
  const authorizedLink = { ...linkRequest, approvalId: linkApproval.approval_id };
  await writeFile(ledgerRecord, originalRecord + '\n');
  assert.equal((await invoke('execute', authorizedLink)).code, 'ability_plan_changed');
  await writeFile(ledgerRecord, originalRecord);
  const linked = await invoke('execute', authorizedLink);
  assert.equal(linked.ok, true, JSON.stringify(linked));
  const stored = JSON.parse(await readFile(ledgerRecord));
  assert.equal(stored.correlation.eval_run_id, 'fixture-eval');
  assert.equal(stored.status, JSON.parse(originalRecord).status);
  assert.equal(stored.verdict, JSON.parse(originalRecord).verdict);

  const sourceFixtures = join(ctx.workspace, 'examples/research-report/sources');
  await mkdir(sourceFixtures, { recursive: true });
  await writeFile(join(sourceFixtures, 'pricing.md'), '# Local pricing fixture\n');
  await writeFile(join(ctx.workspace, 'checkpoint.json'), JSON.stringify({
    id: 'kiro_checkpoint', name: 'Checkpoint', description: 'Local-only runtime verification.',
    input_schema: { type: 'dict' }, output_schema: { type: 'dict' }, tools: ['timestamp_tool'],
    steps: [
      { id: 'stamp', name: 'Timestamp', type: 'tool', tool_name: 'timestamp_tool', input_from: ['input'], output_key: 'time' },
      { id: 'hold', name: 'Review', type: 'approval', approval_required: true,
        approval_gate: { reason: 'Review timestamp.', summary: 'Operator checkpoint' }, input_from: ['time'], output_key: 'approval' },
    ],
  }));
  const dispatchRun = call('kujo.dispatch.workflow.run', { workflow_file: 'checkpoint.json', topic: 'Checkpoint' }, 'checkpoint');
  const dispatchPlan = await invoke('plan', dispatchRun);
  const dispatched = { ...dispatchRun, planDigest: dispatchPlan.plan.plan_digest };
  const dispatchApproval = await invoke('approve', dispatched);
  const paused = await invoke('execute', { ...dispatched, approvalId: dispatchApproval.approval_id });
  assert.equal(paused.ok, true, JSON.stringify(paused));
  assert.equal(paused.result.status, 'paused');
  assert.match(paused.result.run_id, /^run-/);
  const runId = paused.result.run_id;
  async function reviewed(call) {
    const plan = await invoke('plan', call);
    assert.equal(plan.ok, true, JSON.stringify(plan));
    const request = { ...call, planDigest: plan.plan.plan_digest };
    const approval = await invoke('approve', request);
    assert.equal(approval.ok, true, JSON.stringify(approval));
    return invoke('execute', { ...request, approvalId: approval.approval_id });
  }
  const runs = await reviewed(call('kujo.dispatch.runs.list', {}, 'list-checkpoint'));
  assert.equal(runs.ok, true, JSON.stringify(runs));
  assert.ok(runs.result.runs.some(row => row.run_id === runId && row.status === 'paused'));
  const inspection = await reviewed(call('kujo.dispatch.run.inspect', { run_id: runId }, 'inspect-checkpoint'));
  assert.equal(inspection.ok, true, JSON.stringify(inspection));
  const { allowed_actions, ...exact } = inspection.result.checkpoint;
  assert.ok(allowed_actions.includes('approve'));
  const invalidDecision = await reviewed(call('kujo.dispatch.checkpoint.decide', {
    ...exact, expected_revision: exact.expected_revision + 1, decision: 'approve', response: 'Fixture approval',
  }, 'wrong-checkpoint-revision'));
  assert.equal(invalidDecision.code, 'dispatch_checkpoint_changed');
  const statePath = join(ctx.workspace, '.kujo/dispatch', runId, 'state.json');
  const stateBefore = await readFile(statePath, 'utf8');
  await writeFile(statePath, stateBefore + '\n');
  const modifiedState = await reviewed(call('kujo.dispatch.checkpoint.decide', {
    ...exact, decision: 'approve', response: 'Fixture approval',
  }, 'modified-checkpoint-state'));
  assert.equal(modifiedState.code, 'dispatch_checkpoint_provenance');
  await writeFile(statePath, stateBefore);
  const resumed = await reviewed(call('kujo.dispatch.checkpoint.decide', {
    ...exact, decision: 'approve', response: 'Fixture approval',
  }, 'resume-checkpoint'));
  assert.equal(resumed.ok, true, JSON.stringify(resumed));
  assert.equal(resumed.result.status, 'completed');

  const workcellRun = call('kujo.workcell.definition.run', { file: 'workcell.json' }, 'isolated-fixture');
  const changed = JSON.parse(await readFile(join(ctx.workspace, 'workcell.json')));
  changed.network.mode = 'default';
  await writeFile(join(ctx.workspace, 'workcell.json'), JSON.stringify(changed));
  const denyPlan = await invoke('plan', workcellRun);
  const deny = { ...workcellRun, planDigest: denyPlan.plan.plan_digest };
  const denyApproval = await invoke('approve', deny);
  assert.equal((await invoke('execute', { ...deny, approvalId: denyApproval.approval_id })).code, 'workcell_policy_denied');

  const child = spawn(process.execPath, [join(root, 'src/mcp.mjs'), ctx.binding]);
  t.after(() => child.kill());
  const lines = createInterface({ input: child.stdout });
  let counter = 0;
  const rpc = async (method, params = {}) => {
    const reply = once(lines, 'line');
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++counter, method, params }) + '\n');
    return JSON.parse((await reply)[0]).result;
  };
  await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {} });
  assert.ok((await rpc('tools/list')).tools.some(tool => tool.name === 'kujo_ability_execute'));
  const exposed = await rpc('tools/call', { name: 'kujo_ability_inspect',
    arguments: { id: 'kujo.dispatch.workflow.run' } });
  assert.equal(exposed.structuredContent.definition.id, 'kujo.dispatch.workflow.run');
  child.stdin.end();
  assert.equal(ctx.install('--ability-profile', 'off').status, 0);
  assert.equal((await executeAbility(await loadBinding(ctx.binding), 'list', {})).code, 'ability_profile_disabled');
});

test('OpenCode source review uses the pinned read-side tools and leaves files alone', async t => {
  const sources = process.env.KUJO_ABILITY_SOURCES || join(root, '..');
  const adapter = process.env.KUJO_CMD_ADAPTER || join(sources, 'kujo-cmd');
  if (!(await realpath(join(sources, 'kujo-opencode/lib/source-tools.mjs')).catch(() => null))) {
    return t.skip('Canonical kujo-opencode source is unavailable.');
  }
  const ctx = await fixture(t, ['--ability-profile', 'full', '--ability-adapter', adapter, '--ability-sources', sources]);
  const { binding: loadBinding } = await import('../src/workspace.mjs');
  const { executeAbility } = await import('../src/ability.mjs');
  const config = await loadBinding(ctx.binding);
  const invoke = (id, input, invocation = 'fixture') =>
    executeAbility(config, 'execute', { request: { id, input, invocation }, surface: 'mcp' });
  await writeFile(join(ctx.workspace, 'pricing.kujo'), 'print(60)\n');
  const reviewed = await invoke('kujo.opencode.source.inspect', { file: 'pricing.kujo' });
  assert.equal(reviewed.ok, true, JSON.stringify(reviewed));
  assert.equal(reviewed.result.executed_program, false);
  assert.equal(reviewed.result.sha256, digest('print(60)\n'));
  const formatted = await invoke('kujo.opencode.source.format', { file: 'pricing.kujo' });
  assert.equal(formatted.ok, true, JSON.stringify(formatted));
  assert.equal(formatted.result.modified_source, false);
  assert.equal(await readFile(join(ctx.workspace, 'pricing.kujo'), 'utf8'), 'print(60)\n');
  const snapshot = await invoke('kujo.opencode.source.preview', {
    mode: 'run', entry: 'pricing.kujo', files: ['pricing.kujo'],
  });
  assert.equal(snapshot.ok, true, JSON.stringify(snapshot));
  assert.deepEqual(snapshot.result.files, [{ path: 'pricing.kujo', sha256: digest('print(60)\n'), size: 10 }]);
  const execution = { request: { id: 'kujo.opencode.source.execute', invocation: 'run-reviewed',
    input: snapshot.result.execution_input }, surface: 'mcp' };
  const plan = await executeAbility(config, 'plan', execution);
  const exact = { ...execution, planDigest: plan.plan.plan_digest };
  assert.equal((await executeAbility(config, 'execute', exact)).code, 'ability_approval_required');
  const approval = await executeAbility(config, 'approve', exact);
  const actual = await executeAbility(config, 'execute', { ...exact, approvalId: approval.approval_id });
  assert.equal(actual.ok, true, JSON.stringify(actual));
  assert.equal(actual.result.sandbox, 'kujo-untrusted');
  const escaped = await invoke('kujo.opencode.source.preview', {
    mode: 'run', entry: '../pricing.kujo', files: ['../pricing.kujo'],
  }, 'escaped-snapshot');
  assert.equal(escaped.ok, false);
});

test('canonical starter creation is approval-bound and detects later edits', async t => {
  const sources = process.env.KUJO_ABILITY_SOURCES || join(root, '..');
  const adapter = process.env.KUJO_CMD_ADAPTER || join(sources, 'kujo-cmd');
  if (!(await realpath(join(sources, 'kujo-opencode/lib/starters.mjs')).catch(() => null))) {
    return t.skip('Canonical kujo-opencode source is unavailable.');
  }
  const ctx = await fixture(t, ['--ability-profile', 'full', '--ability-adapter', adapter, '--ability-sources', sources]);
  const { binding: loadBinding } = await import('../src/workspace.mjs');
  const { executeAbility } = await import('../src/ability.mjs');
  const config = await loadBinding(ctx.binding);
  const invoke = (action, payload) => executeAbility(config, action, payload);
  const call = (name, input, invocation = name) =>
    ({ request: { id: 'kujo.opencode.starter.' + name, input, invocation }, surface: 'mcp' });
  const target = { kind: 'script', name: 'kiro-demo' };
  const preview = await invoke('execute', call('preview', target));
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.ok(preview.result.files.length > 0);
  assert.ok(preview.result.files.every(file => file.content === undefined));
  await assert.rejects(realpath(join(ctx.workspace, target.name)), { code: 'ENOENT' });
  const create = call('create', preview.result.creation_input);
  const planned = await invoke('plan', create);
  const request = { ...create, planDigest: planned.plan.plan_digest };
  assert.equal((await invoke('execute', request)).code, 'ability_approval_required');
  const approval = await invoke('approve', request);
  const approved = { ...request, approvalId: approval.approval_id };
  const created = await invoke('execute', approved);
  assert.equal(created.ok, true, JSON.stringify(created));
  assert.equal((await invoke('execute', approved)).replayed, true);
  const inspect = call('inspect', preview.result.creation_input);
  assert.equal((await invoke('execute', inspect)).result.status, 'complete');
  await writeFile(join(ctx.workspace, created.result.entrypoint), 'print(73)\n');
  assert.equal((await invoke('execute', call('inspect', preview.result.creation_input, 'inspect-changed'))).result.status, 'changed');
  assert.equal((await invoke('execute', call('preview', target, 'existing-starter'))).ok, false);
});

test('canonical local knowledge, MCP generation, and agent smoke use no provider', async t => {
  const sources = process.env.KUJO_ABILITY_SOURCES || join(root, '..');
  const adapter = process.env.KUJO_CMD_ADAPTER || join(sources, 'kujo-cmd');
  for (const path of ['kujo-opencode/lib/knowledge.mjs', 'rag/main.kujo', 'mcp/mcp.kujo',
    'agents-sdk/examples/examples_smoke_runner.kujo']) {
    if (!(await realpath(join(sources, path)).catch(() => null))) return t.skip('Canonical workspace tool sources are unavailable.');
  }
  const ctx = await fixture(t, ['--ability-profile', 'full', '--ability-adapter', adapter, '--ability-sources', sources]);
  const { binding: loadBinding } = await import('../src/workspace.mjs');
  const { executeAbility } = await import('../src/ability.mjs');
  const config = await loadBinding(ctx.binding);
  const invoke = (action, input) => executeAbility(config, action, input);
  const call = (id, input, invocation = id.split('.').at(-1)) => ({ request: { id, input, invocation }, surface: 'mcp' });
  async function approved(request) {
    const planned = await invoke('plan', request);
    assert.equal(planned.ok, true, JSON.stringify(planned));
    const reviewed = { ...request, planDigest: planned.plan.plan_digest };
    const approval = await invoke('approve', reviewed);
    assert.equal(approval.ok, true, JSON.stringify(approval));
    const result = await invoke('execute', { ...reviewed, approvalId: approval.approval_id });
    assert.equal(result.ok, true, JSON.stringify(result));
    return result;
  }

  await mkdir(join(ctx.workspace, 'docs'));
  const guide = join(ctx.workspace, 'docs', 'guide.md');
  await writeFile(guide, '# Kiro guide\n\nUse an explicit workspace and review acceptance receipts.\n');
  const preview = await invoke('execute', call('kujo.opencode.knowledge.preview', { path: 'docs' }));
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.result.files[0].path, 'guide.md');
  assert.equal((await approved(call('kujo.opencode.knowledge.index', preview.result.index_input))).result.state, 'indexed');
  assert.equal((await invoke('execute', call('kujo.opencode.knowledge.status', {}))).result.state, 'current');
  const answer = await invoke('execute', call('kujo.opencode.knowledge.query', { question: 'How should I review acceptance receipts?' }));
  assert.equal(answer.ok, true, JSON.stringify(answer));
  assert.equal(answer.result.citation_root, 'docs');
  const privateAnswer = await invoke('receipt', { id: answer.receipt.receipt_id });
  assert.match(JSON.stringify(privateAnswer.receipt.result.result), /guide[.]md/);
  await writeFile(guide, '# Changed\n');
  assert.equal((await invoke('execute', call('kujo.opencode.knowledge.status', {}, 'changed-corpus'))).result.state, 'stale');
  assert.equal((await approved(call('kujo.opencode.knowledge.recover', {}))).result.recovered, false);

  const target = { output_dir: 'mcp-fixture' };
  const mcpPreview = await invoke('execute', call('kujo.opencode.mcp.preview', target, 'mcp-preview'));
  assert.equal(mcpPreview.ok, true, JSON.stringify(mcpPreview));
  await assert.rejects(realpath(join(ctx.workspace, target.output_dir)), { code: 'ENOENT' });
  const generated = await approved(call('kujo.opencode.mcp.generate', target));
  assert.ok(generated.result.generated_tools > 0);
  assert.equal((await approved(call('kujo.hermes.mcp.make.execute', { output_dir: 'profile-fixture' }))).result.exit_code, 0);
  await realpath(join(ctx.workspace, 'profile-fixture', 'repo-profile.json'));
  const smoke = await approved(call('kujo.opencode.agents.smoke', {}));
  assert.ok(smoke.result.examples.length >= 7);
  assert.ok(smoke.result.examples.every(example => example.passed && !example.requires_network));
});

test('private service profile controls Gateway discovery, Leash delivery, and Watchdog reads', async t => {
  const sources = process.env.KUJO_ABILITY_SOURCES || join(root, '..');
  const adapter = process.env.KUJO_CMD_ADAPTER || join(sources, 'kujo-cmd');
  if (!(await realpath(join(sources, 'kujo-opencode/lib/gateway.mjs')).catch(() => null))) {
    return t.skip('Canonical service adapters are unavailable.');
  }
  const ctx = await fixture(t, ['--ability-profile', 'full', '--ability-adapter', adapter, '--ability-sources', sources]);
  const { binding: loadBinding } = await import('../src/workspace.mjs');
  const { executeAbility } = await import('../src/ability.mjs');
  const tool = { name: 'fixture_read', abilityId: 'kujo.fixture.read', abilityVersion: '1.0.0',
    abilityDigest: 'a'.repeat(64), execution: '/v1/abilities/fixture/read/run',
    inputSchema: { type: 'object' }, outputSchema: { type: 'object' }, effects: [{ kind: 'read', resource: 'fixture' }] };
  const { LocalAbilityRuntime, FileAbilityState, digest: canonicalDigest } =
    await import(pathToFileURL(join(sources, 'kujo-opencode/.generated/local-runtime.mjs')));
  const definition = { schema: 'kujo.ability/v1', id: tool.abilityId, version: tool.abilityVersion,
    description: 'Read a synthetic value.', input_schema: tool.inputSchema, output_schema: tool.outputSchema,
    effects: tool.effects, idempotency: { mode: 'intrinsic' } };
  tool.abilityDigest = canonicalDigest(definition);
  const profile = { schema: 'kujo.ability-profile/v1', id: 'kujo.profile.fixture', version: '1.0.0',
    description: 'Gateway test', default: true, extends: [], ability_ids: [definition.id], metadata: {} };
  const remote = new LocalAbilityRuntime({ abilities: [{ definition, tool: { name: tool.name }, handler: async () => ({ value: 73 }) }],
    profiles: [profile], profileId: profile.id,
    state: new FileAbilityState({ statePath: join(ctx.state, 'remote.json'), receiptsPath: join(ctx.state, 'remote-receipts.jsonl') }) });
  const calls = [];
  const server = createServer(async (req, res) => {
    calls.push({ url: req.url, token: req.headers.authorization });
    if (req.url === '/v1/ai/mcp/tools') {
      res.end(JSON.stringify({ tools: [tool, { ...tool, name: 'withheld', abilityId: 'kujo.fixture.withheld' }] }));
    } else if (req.url === tool.execution) {
      const parts = [];
      for await (const chunk of req) parts.push(chunk);
      const payload = JSON.parse(Buffer.concat(parts));
      const value = await remote.execute({ abilityId: definition.id, input: payload.input,
        controls: { invocationId: payload.invocation_id } });
      res.end(JSON.stringify({ receipt: value.receipt }));
    } else if (req.url === '/v1/intervention-events') {
      const parts = [];
      for await (const chunk of req) parts.push(chunk);
      const event = JSON.parse(Buffer.concat(parts));
      res.end(JSON.stringify({ status: 'awaiting_decision', event_id: event.event_id }));
    } else {
      res.end(JSON.stringify({ synthetic_metric: 17 }));
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const servicePath = join(ctx.state, 'services.json');
  const services = { gateway: { origin, token: 'fixture-gateway', allow: [tool.abilityId] },
    leash: { origin, token: 'fixture-leash' }, watchdog: { origin, token: 'fixture-watchdog' } };
  await writeFile(servicePath, JSON.stringify(services), { mode: 0o600 });
  assert.equal(ctx.install('--ability-services', servicePath).status, 0);
  const config = await loadBinding(ctx.binding);
  const invoke = (action, input) => executeAbility(config, action, input);
  const call = (id, input, invocation = id.split('.').at(-1)) => ({ request: { id: 'kujo.opencode.' + id, input, invocation }, surface: 'mcp' });
  const listed = await invoke('execute', call('gateway.list', {}));
  assert.deepEqual(listed.result.tools, [tool]);
  const state = await invoke('execute', call('leash.status', {}));
  assert.equal(state.result.configured, true);
  assert.equal(calls.length, 1);
  const watchdog = await invoke('execute', call('watchdog.read', { path: '/healthz' }));
  assert.equal(watchdog.result.http_status, 200);
  assert.deepEqual(calls[1], { url: '/healthz', token: 'Bearer fixture-watchdog' });

  const delivery = call('leash.deliver', { origin, event: { event_id: 'leash-fixture' } });
  const plan = await invoke('plan', delivery);
  const exact = { ...delivery, planDigest: plan.plan.plan_digest };
  assert.equal((await invoke('execute', exact)).code, 'ability_approval_required');
  const approval = await invoke('approve', exact);
  await writeFile(servicePath, JSON.stringify({ ...services, watchdog: { origin } }));
  assert.equal((await invoke('execute', { ...exact, approvalId: approval.approval_id })).code, 'ability_plan_changed');
  await writeFile(servicePath, JSON.stringify(services));
  const delivered = await invoke('execute', { ...exact, approvalId: approval.approval_id });
  assert.equal(delivered.result.status, 'awaiting_decision');
  assert.deepEqual(calls[2], { url: '/v1/intervention-events', token: 'Bearer fixture-leash' });
  assert.ok(!JSON.stringify(delivered).includes('fixture-leash'));
  const denied = call('gateway.call', { origin, tool: { ...tool, abilityId: 'kujo.fixture.withheld' },
    input: {}, invocation_id: 'withheld', idempotency_key: 'withheld' });
  const deniedPlan = await invoke('plan', denied);
  const deniedExact = { ...denied, planDigest: deniedPlan.plan.plan_digest };
  const deniedGrant = await invoke('approve', deniedExact);
  assert.equal((await invoke('execute', { ...deniedExact, approvalId: deniedGrant.approval_id })).code, 'kiro_service_ability_denied');
  assert.equal(calls.length, 3);
  const allowed = call('gateway.call', { origin, tool, input: {}, invocation_id: 'gateway-fixture',
    idempotency_key: 'gateway-fixture' }, 'allowed-gateway');
  const allowedPlan = await invoke('plan', allowed);
  const allowedExact = { ...allowed, planDigest: allowedPlan.plan.plan_digest };
  const allowedGrant = await invoke('approve', allowedExact);
  const returned = await invoke('execute', { ...allowedExact, approvalId: allowedGrant.approval_id });
  assert.equal(returned.result.remote_status, 'succeeded', JSON.stringify(returned));
  assert.match(returned.result.remote_receipt_id, /^receipt-/);
  assert.deepEqual(calls.at(-1), { url: tool.execution, token: 'Bearer fixture-gateway' });
});

test('Foreman plans local checks and labels caller-supplied release evidence', async t => {
  const sources = process.env.KUJO_ABILITY_SOURCES || join(root, '..');
  const adapter = process.env.KUJO_CMD_ADAPTER || join(sources, 'kujo-cmd');
  if (!(await realpath(join(sources, 'kujo-foreman/main.kujo')).catch(() => null))) {
    return t.skip('Canonical kujo-foreman source is unavailable.');
  }
  const ctx = await fixture(t, ['--ability-profile', 'full', '--ability-adapter', adapter, '--ability-sources', sources]);
  const { binding: loadBinding } = await import('../src/workspace.mjs');
  const { executeAbility } = await import('../src/ability.mjs');
  const config = await loadBinding(ctx.binding);
  const invoke = (id, input, invocation = 'fixture') =>
    executeAbility(config, 'execute', { request: { id, input, invocation }, surface: 'mcp' });
  await writeFile(join(ctx.workspace, 'package.json'), '{"scripts":{"test":"exit 73"}}');
  const plan = await invoke('kujo.foreman.verification.plan', { repository: '.' });
  assert.equal(plan.ok, true, JSON.stringify(plan));
  assert.ok(plan.result.checks.some(check => check.id === 'verify-node-tests'));
  const outside = await invoke('kujo.foreman.verification.plan', { repository: '..' }, 'outside-foreman');
  assert.equal(outside.ok, false);
  const git = (...args) => {
    const result = spawnSync('git', ['-C', ctx.workspace, ...args], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  git('init', '-q');
  git('add', 'package.json');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'Base');
  const base = git('rev-parse', 'HEAD');
  await writeFile(join(ctx.workspace, 'review.txt'), 'Synthetic change\n');
  git('add', 'review.txt');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'Head');
  const head = git('rev-parse', 'HEAD');
  const changes = await invoke('kujo.foreman.change.analyze', { repository: '.', base_ref: base, head_ref: head });
  assert.equal(changes.result.ok, true, JSON.stringify(changes));
  assert.equal(changes.result.changed_files, 1);
  assert.equal(changes.result.head_commit, head);
  const changeReceipt = await executeAbility(config, 'receipt', { id: changes.receipt.receipt_id });
  assert.match(changeReceipt.receipt.result.diff_sha256, /^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(changeReceipt).includes('Synthetic change'));
  async function reviewed(id, input, invocation) {
    const request = { request: { id, input, invocation }, surface: 'mcp' };
    const plan = await executeAbility(config, 'plan', request);
    assert.equal(plan.ok, true, JSON.stringify(plan));
    const exact = { ...request, planDigest: plan.plan.plan_digest };
    const approval = await executeAbility(config, 'approve', exact);
    return executeAbility(config, 'execute', { ...exact, approvalId: approval.approval_id });
  }
  const target = join(ctx.workspace, 'review.txt');
  const typo = 'We saw threee items.\n';
  await writeFile(target, typo);
  const repaired = await reviewed('kujo.foreman.repair.apply-bounded', {
    repository: '.', idempotency_key: 'foreman-fixture-repair',
    proposal: { kind: 'deterministic', rule: 'docs-common-typo-v1', path: 'review.txt',
      expected_digest: digest(typo), find: 'threee', replace: 'three' },
  }, 'foreman-fixture-repair');
  assert.equal(repaired.result.ok, true, JSON.stringify(repaired));
  assert.equal(repaired.result.after_digest, digest('We saw three items.\n'));
  assert.equal(await readFile(target, 'utf8'), typo);
  await writeFile(join(ctx.workspace, 'main.kujo'), 'print(60)\n');
  const staticCheck = await reviewed('kujo.foreman.verification.execute', { repository: '.', check_id: 'verify-kujo-check' }, 'foreman-static');
  assert.equal(staticCheck.result.status, 'passed', JSON.stringify(staticCheck));
  const nodeCheck = await reviewed('kujo.foreman.verification.execute', { repository: '.', check_id: 'verify-node-tests' }, 'foreman-node');
  assert.equal(nodeCheck.result.status, 'blocked', JSON.stringify(nodeCheck));
  const verdict = await invoke('kujo.foreman.release.judge', { run: {} });
  assert.equal(verdict.ok, true, JSON.stringify(verdict));
  assert.equal(verdict.result.disposition, 'BLOCKED');
  const supplied = await invoke('kujo.foreman.release.judge', {
    run: { verification_results: [{ id: 'fixture', required: true, status: 'passed' }], evidence: [{ id: 'fixture' }] },
  }, 'foreman-supplied');
  assert.equal(supplied.result.disposition, 'READY_TO_SHIP');
  assert.equal(supplied.result.evidence_origin, 'caller_supplied');
});

test('projects and removes a bounded native registry agent and rejects an effectful agent', async t => {
  const registry = process.env.KUJO_AGENT_REGISTRY || join(root, '..', 'kujo-agents');
  if (!(await realpath(join(registry, 'agent-registry.json')).catch(() => null))) return t.skip('Agent Registry fixture is unavailable.');
  const ctx = await fixture(t, ['--agents', 'chain.code-reviewer', '--agent-registry', registry]);
  const profile = join(ctx.workspace, '.kiro/agents/kujo-chain-code-reviewer.json');
  const value = JSON.parse(await readFile(profile));
  assert.ok(value.permissions.rules.some(rule => rule.capability === 'subagent' && rule.effect === 'deny'));
  assert.ok(value.tools.includes('@kujo-kiro/kujo_spec_status'));
  assert.ok(!value.tools.includes('@kujo-kiro/kujo_ability_execute'));
  assert.equal(ctx.install('--agents', 'chain.general-commander,chain.code-reviewer', '--agent-registry', registry,
    '--delegate-to', 'chain.code-reviewer').status, 0);
  const commander = JSON.parse(await readFile(join(ctx.workspace, '.kiro/agents/kujo-chain-general-commander.json')));
  assert.ok(commander.tools.includes('subagent/kujo-chain-code-reviewer'));
  assert.deepEqual(commander.permissions.rules.find(rule => rule.capability === 'subagent').match, ['kujo-chain-code-reviewer']);
  const fixtureRegistry = join(ctx.state, 'registry');
  await mkdir(join(fixtureRegistry, 'chain-of-command', 'code-reviewer'), { recursive: true });
  await cp(join(registry, 'agent-registry.json'), join(fixtureRegistry, 'agent-registry.json'));
  await cp(join(registry, 'chain-of-command/code-reviewer/AGENT.md'), join(fixtureRegistry, 'chain-of-command/code-reviewer/AGENT.md'));
  const manifest = JSON.parse(await readFile(join(registry, 'chain-of-command/code-reviewer/manifest.json')));
  manifest.permissions.maximum = 'APPLY';
  await writeFile(join(fixtureRegistry, 'chain-of-command/code-reviewer/manifest.json'), JSON.stringify(manifest));
  assert.equal(ctx.install('--agents', 'chain.code-reviewer', '--agent-registry', fixtureRegistry).status, 1);
  assert.equal(ctx.uninstall().status, 0);
  await assert.rejects(readFile(profile), { code: 'ENOENT' });
});

test('Loop approval binds the committed revision and exact configuration', async t => {
  const sources = process.env.KUJO_ABILITY_SOURCES || join(root, '..');
  const adapter = process.env.KUJO_CMD_ADAPTER || join(sources, 'kujo-cmd');
  if (!(await realpath(join(sources, 'kujo-workflows/loop-engineering/scripts/run-workflow.sh')).catch(() => null))) {
    return t.skip('Canonical Loop source is unavailable.');
  }
  const ctx = await fixture(t, ['--ability-profile', 'full', '--ability-adapter', adapter, '--ability-sources', sources,
    '--loop-workcell-image', 'sha256:' + 'a'.repeat(64)]);
  const { binding: loadBinding } = await import('../src/workspace.mjs');
  const { executeAbility } = await import('../src/ability.mjs');
  const config = await loadBinding(ctx.binding);
  const invoke = (action, input) => executeAbility(config, action, input);
  const call = (id, input, invocation) => ({ request: { id, input, invocation }, surface: 'mcp' });
  const git = (...args) => {
    const result = spawnSync('git', ['-C', ctx.workspace, ...args], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  };
  git('init', '-q');
  git('add', 'output');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'Fixture');
  await writeFile(join(ctx.workspace, 'loop.yml'), 'objective: A safe fixture\n');
  const loopRequest = call('kujo.workflows.loop.run', { config: 'loop.yml' }, 'loop-stale-config');
  const loopPlan = await invoke('plan', loopRequest);
  assert.match(loopPlan.plan.input_files_sha256.loop_revision, /^[a-f0-9]{40}$/);
  const reviewed = { ...loopRequest, planDigest: loopPlan.plan.plan_digest };
  const approved = await invoke('approve', reviewed);
  await writeFile(join(ctx.workspace, 'loop.yml'), 'objective: A changed fixture\n');
  assert.equal((await invoke('execute', { ...reviewed, approvalId: approved.approval_id })).code, 'ability_plan_changed');
});

test('WebOps launch denies site directories outside the approved workspace', async t => {
  const sources = process.env.KUJO_ABILITY_SOURCES || join(root, '..');
  const adapter = process.env.KUJO_CMD_ADAPTER || join(sources, 'kujo-cmd');
  if (!(await realpath(join(sources, 'webops-factory/src/factory.py')).catch(() => null))) {
    return t.skip('Canonical WebOps source is unavailable.');
  }
  const ctx = await fixture(t, ['--ability-profile', 'full', '--ability-adapter', adapter, '--ability-sources', sources]);
  const { binding: loadBinding } = await import('../src/workspace.mjs');
  const { executeAbility } = await import('../src/ability.mjs');
  const config = await loadBinding(ctx.binding);
  await writeFile(join(ctx.workspace, 'mission.json'), JSON.stringify({ site: ctx.state }));
  const input = { request: { id: 'kujo.kiro.factory.webops.run', invocation: 'outside-webops',
    input: { mission_file: 'mission.json', mode: 'fixture' } }, surface: 'mcp' };
  const plan = await executeAbility(config, 'plan', input);
  const exact = { ...input, planDigest: plan.plan.plan_digest };
  const approval = await executeAbility(config, 'approve', exact);
  const result = await executeAbility(config, 'execute', { ...exact, approvalId: approval.approval_id });
  assert.equal(result.code, 'factory_site_outside_workspace');
});

test('operator connector registration stays workspace scoped and preserves approvals', async t => {
  const ctx = await fixture(t);
  const external = join(ctx.state, 'software-factory');
  await mkdir(join(external, 'bin'), { recursive: true });
  await writeFile(join(external, 'bin/software-factory.mjs'), 'process.exit(0);');
  assert.equal(ctx.install('--software-factory', external).status, 0);
  const mcp = join(ctx.workspace, '.kiro/settings/mcp.json');
  const configs = JSON.parse(await readFile(mcp)).mcpServers;
  assert.equal(configs['kujo-software-factory'].autoApprove, undefined);
  assert.equal(configs['kujo-software-factory'].args.at(-1), 'software');
  assert.equal(ctx.install('--collaboration', ctx.workspace).status, 1);
  assert.equal(ctx.install('--software-factory', 'off').status, 0);
  assert.equal(JSON.parse(await readFile(mcp)).mcpServers['kujo-software-factory'], undefined);
});


test('canonical connector reports signal termination as a failure', async t => {
  const ctx = await fixture(t);
  const external = join(ctx.state, 'software-factory');
  await mkdir(join(external, 'bin'), { recursive: true });
  await writeFile(join(external, 'bin/software-factory.mjs'), 'process.kill(process.pid, "SIGTERM");');
  assert.equal(ctx.install('--software-factory', external).status, 0);
  const output = spawnSync(process.execPath, [join(root, 'src/canonical-mcp.mjs'), ctx.binding, 'software'],
    { encoding: 'utf8', timeout: 10000 });
  assert.equal(output.status, 143, output.stderr);
});

test('Ability cancellation reaches the runtime worker and preserves a cancelled receipt', async t => {
  const sources = process.env.KUJO_ABILITY_SOURCES || join(root, '..');
  const adapter = process.env.KUJO_CMD_ADAPTER || join(sources, 'kujo-cmd');
  if (!(await realpath(adapter).catch(() => null))) return t.skip('Canonical Ability adapter is unavailable.');
  const ctx = await fixture(t, ['--ability-profile', 'full', '--ability-adapter', adapter, '--ability-sources', sources]);
  const mailbox = join(ctx.state, 'ready');
  const terminalMailbox = join(ctx.state, 'terminal-ready');
  await mkdir(mailbox);
  await mkdir(terminalMailbox);
  const launcher = join(ctx.state, 'runtime-fixture');
  await writeFile(launcher, '#!/bin/sh\n' +
    'if [ "$1" = --version ]; then echo "kujo 1.10.0"; exit 0; fi\n' +
    'case "$*" in *terminal.kujo) marker="' + join(terminalMailbox, 'started') + '";; ' +
    '*) marker="' + join(mailbox, 'started') + '";; esac\n' +
    ': > "$marker"\nexec /bin/sleep 60\n', { mode: 0o700 });
  assert.equal(ctx.install('--kujo', launcher).status, 0);
  await writeFile(join(ctx.workspace, 'example.kujo'), 'print("check")\n');
  const { binding: loadBinding } = await import('../src/workspace.mjs');
  const { executeAbility } = await import('../src/ability.mjs');
  const config = await loadBinding(ctx.binding);
  const controller = new AbortController();
  const watcher = watch(mailbox);
  t.after(() => { watcher.close(); controller.abort(); });
  const started = once(watcher, 'change', { signal: AbortSignal.timeout(15000) });
  const pending = executeAbility(config, 'execute', { surface: 'mcp', request: {
    id: 'kujo.runtime.source.check', invocation: 'offline-cancellation', input: { file: 'example.kujo' },
  } }, controller.signal);
  const ready = await Promise.race([started, pending.then(result => { throw new Error(JSON.stringify(result)); })]);
  assert.equal(ready[1], 'started');
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  const requestFile = join(ctx.state, 'request.json');
  await writeFile(join(ctx.workspace, 'terminal.kujo'), 'print("check")\n');
  await writeFile(requestFile, JSON.stringify({
    id: 'kujo.runtime.source.check', invocation: 'terminal-cancellation', input: { file: 'terminal.kujo' },
  }));
  const terminalWatcher = watch(terminalMailbox);
  t.after(() => terminalWatcher.close());
  const terminalReady = once(terminalWatcher, 'change', { signal: AbortSignal.timeout(15000) });
  const terminal = spawn(process.execPath, [cli, 'ability-execute', '--binding', ctx.binding, '--request', requestFile]);
  t.after(() => terminal.kill());
  const terminalExit = once(terminal, 'close');
  const entered = await Promise.race([terminalReady, terminalExit.then(() => { throw new Error('CLI exited before starting the check.'); })]);
  assert.equal(entered[1], 'started');
  terminal.kill('SIGINT');
  assert.deepEqual(await terminalExit, [130, null]);
  const receipts = (await readFile(join(config.state, 'abilities/receipts.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
  for (const invocation of ['offline-cancellation', 'terminal-cancellation']) {
    assert.equal(receipts.find(receipt => receipt.invocation_id === invocation)?.status, 'cancelled');
  }
});
