import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { arch, cpus, release, tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { createInterface } from 'node:readline';

const [repository, kujo, evalPath, sources, samples = '5'] = process.argv.slice(2);
if (!repository || !kujo || !evalPath || !/^[1-9]\d?$/.test(samples)) {
  throw new Error('Usage: node scripts/performance.mjs /absolute/checkout /absolute/kujo /absolute/eval [/absolute/sources] [samples]');
}
const root = await realpath(repository);
const directory = await realpath(await mkdtemp(join(tmpdir(), 'kiro-perf-')));
const digest = value => createHash('sha256').update(value).digest('hex');
const state = join(directory, 'state');
const workspace = join(directory, 'workspace');
const med = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const at = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[at] : (sorted[at] + sorted[at - 1]) / 2;
};
const result = { environment: { architecture: arch(), cpu: cpus()[0].model, os: release(), node: process.version },
  samples: Number(samples), workloads: {} };
async function measure(label, operation) {
  const values = [];
  await operation(0);
  for (let i = 1; i <= Number(samples); i++) {
    const start = performance.now();
    await operation(i);
    values.push(Math.round((performance.now() - start) * 10) / 10);
  }
  result.workloads[label] = { median_ms: med(values), times_ms: values };
}
const cli = (...args) => {
  const run = spawnSync(process.execPath, [join(root, 'src/cli.mjs'), ...args], { encoding: 'utf8', timeout: 30000 });
  assert.equal(run.status, 0, run.stderr || run.stdout || String(run.error));
  return JSON.parse(run.stdout);
};
let child;
try {
  await cp(join(root, 'examples/pricing'), workspace, { recursive: true });
  await mkdir(state, { mode: 0o700 });
  const args = ['--workspace', workspace, '--state-directory', state, '--kujo', kujo, '--eval', evalPath];
  const configured = cli('install', ...args, ...(sources ? ['--ability-profile', 'full', '--ability-adapter', join(sources, 'kujo-cmd'), '--ability-sources', sources] : []));
  const { binding, evidence } = configured;
  const specRoot = join(workspace, '.kiro/specs');
  const requirements = [];
  const design = [];
  const tasks = [];
  for (let i = 1; i <= 36; i++) {
    requirements.push(`### Requirement ${i}: Validate section ${i}\n\n**Acceptance Criteria**\n\n1. Check artifact bytes.\n2. Confirm the approved digest.\n`);
    design.push(`## Design ${i}\n\nReviewed implementation boundary.\n\n_Requirements: ${i}, ${i}.1_\n`);
    tasks.push(`- [x] ${i}. Verify output ${i}\n  _Requirements: ${i}.1, ${i}.2_\n`);
  }
  const large = join(specRoot, 'large');
  await mkdir(large);
  const blob = Buffer.alloc(8 * 1024 * 1024, 82);
  await writeFile(join(workspace, 'output/shared.bin'), blob);
  const blobDigest = digest(blob);
  await writeFile(join(large, 'requirements.md'), ['# Requirements', ...requirements].join('\n'));
  await writeFile(join(large, 'design.md'), ['# Design', ...design].join('\n'));
  await writeFile(join(large, 'tasks.md'), ['# Tasks', ...tasks].join('\n'));
  const shared = join(specRoot, 'shared');
  await mkdir(shared);
  for (const [name, parts] of Object.entries({ requirements, design, tasks })) {
    await writeFile(join(shared, name + '.md'), parts.slice(0, 3).join('\n'));
  }
  const pricing = cli('status', '--binding', binding, '--spec', 'pricing');
  const translated = cli('status', '--binding', binding, '--spec', 'large');
  assert.equal(translated.requirements.length, 36);
  const sharedReport = cli('status', '--binding', binding, '--spec', 'shared');
  const policy = join(state, 'policy.json');
  const bound = (criterion, path, expected) => ({ kind: 'file_sha256', path, expected, binding_sha256: criterion.binding_sha256 });
  const sharedBindings = report => Object.fromEntries(report.requirements.flatMap(row => row.criteria.map(criterion =>
    [criterion.id, bound(criterion, 'output/shared.bin', blobDigest)])));
  await writeFile(policy, JSON.stringify({
    pricing: { '1.1': bound(pricing.requirements[0].criteria[0], 'output/price.txt', digest('USD 60\n')) },
    large: sharedBindings(translated), shared: sharedBindings(sharedReport),
  }), { mode: 0o600 });
  cli('install', ...args, '--policy', policy);
  const created = cli('verify', '--binding', binding, '--spec', 'pricing');
  const firstId = created.record.id;
  const firstTime = Number(firstId.slice(0, 13));
  child = spawn(process.execPath, [join(root, 'src/mcp.mjs'), binding], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout });
  let id = 0;
  async function rpc(method, params = {}) {
    const reply = once(lines, 'line', { signal: AbortSignal.timeout(20000) });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n');
    const [line] = await reply;
    const response = JSON.parse(line);
    assert.equal(response.id, id);
    assert.ok(response.result, line);
    return response.result;
  }
  async function tool(name, args) {
    const response = await rpc('tools/call', { name, arguments: args });
    assert.equal(response.isError, false, JSON.stringify(response));
    return response.structuredContent;
  }
  await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {} });
  const list = await rpc('tools/list');
  result.tool_schema_bytes = Buffer.byteLength(JSON.stringify(list));
  await measure('catalog_repeated', async () => {
    assert.equal((await tool('kujo_catalog_discover', { kind: 'factory' })).total, 5);
  });
  await measure('catalog_distinct', async index => {
    const page = await tool('kujo_catalog_discover', { offset: index });
    assert.equal(page.entries.length, 20);
    assert.equal(page.next_offset, 20 + index);
  });
  await measure('status_1_receipt', async () => {
    assert.equal((await tool('kujo_spec_status', { spec: 'pricing' })).requirements[0].receipt_id, firstId);
  });
  await Promise.all(Array.from({ length: 199 }, (_, index) => {
    const receiptId = `${firstTime - index - 1}-${randomUUID()}`;
    const record = { ...created.record, id: receiptId };
    return writeFile(join(evidence, receiptId + '.json'), JSON.stringify({ record, sha256: digest(JSON.stringify(record)) }), { mode: 0o600 });
  }));
  await measure('status_200_receipts', async () => {
    assert.equal((await tool('kujo_spec_status', { spec: 'pricing' })).requirements[0].receipt_id, firstId);
  });
  await measure('status_36_requirements', async () => {
    assert.equal((await tool('kujo_spec_status', { spec: 'large' })).requirements.length, 36);
  });
  async function checkReceipt(receipt, count) {
    assert.equal(receipt.record.requirements.length, count);
    assert.equal(receipt.record.checks.length, count * 2);
    assert.ok(receipt.record.requirements.every(row => Object.values(row.results).every(outcome => outcome === 'passed')));
    await rm(join(evidence, receipt.record.id + '.json'));
  }
  await measure('verify_6_shared_8_mib', async () => {
    await checkReceipt(await tool('kujo_spec_verify', { spec: 'shared' }), 3);
  });
  const began = performance.now();
  const largeCall = await rpc('tools/call', { name: 'kujo_spec_verify', arguments: { spec: 'large' } });
  const elapsed = Math.round((performance.now() - began) * 10) / 10;
  const largePayload = largeCall.structuredContent;
  if (largeCall.isError) assert.equal(largePayload.message, 'Worker timed out.');
  else await checkReceipt(largePayload, 36);
  result.workloads.verify_72_shared_8_mib = { elapsed_ms: elapsed, outcome: largeCall.isError ? 'timeout' : 'verified' };
  if (sources) await measure('ability_list_full', async () => {
    const response = await tool('kujo_ability_list', { query: 'workcell' });
    assert.ok(response.abilities.some(row => row.id === 'kujo.workcell.definition.inspect'));
  });
  console.log(JSON.stringify(result, null, 2));
} finally {
  if (child) {
    const closed = once(child, 'close');
    child.stdin.end();
    await closed;
  }
  await rm(directory, { recursive: true, force: true });
}
