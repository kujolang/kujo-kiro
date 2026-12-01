import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, open, realpath, rm, writeFile } from 'node:fs/promises';
import { arch, cpus, release, tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { createInterface } from 'node:readline';

const [checkout, kujo, evalPath, count = '5', comparison, artifactKiB = '512'] = process.argv.slice(2);
if (!checkout || !kujo || !evalPath || !/^(0|[1-9]\d?)$/.test(count) ||
    !/^[1-9]\d{0,4}$/.test(artifactKiB) || Number(artifactKiB) > 16384) {
  throw new Error('Usage: node scripts/performance-followup.mjs CHECKOUT KUJO EVAL [samples, 0 for stress only] [comparison checkout] [artifact KiB]');
}
const samples = Number(count);
const sizes = samples ? [4, 12, 36] : [36];
const root = await realpath(checkout);
const scratch = await realpath(await mkdtemp(join(tmpdir(), 'kiro-perf-followup-run-')));
const workspace = join(scratch, 'workspace');
const state = join(scratch, 'state');
const elapsed = start => Math.round((performance.now() - start) * 10) / 10;
const digest = value => createHash('sha256').update(value).digest('hex');
const summary = {
  environment: { node: process.version, arch: arch(), os: release(), cpu: cpus()[0].model },
  artifact_bytes: Number(artifactKiB) * 1024, workloads: {}, dense_projection_sha256: {},
};
const cli = (...args) => {
  const out = spawnSync(process.execPath, [join(root, 'src/cli.mjs'), ...args], { encoding: 'utf8', timeout: 30000 });
  assert.equal(out.status, 0, out.stderr || out.stdout);
  return JSON.parse(out.stdout);
};
const servers = [];
try {
  await cp(join(root, 'examples/pricing'), workspace, { recursive: true });
  await mkdir(state, { mode: 0o700 });
  const options = ['--workspace', workspace, '--state-directory', state, '--kujo', kujo, '--eval', evalPath];
  const { binding, evidence } = cli('install', ...options);
  const specs = join(workspace, '.kiro/specs');
  const dense = join(specs, 'dense');
  await mkdir(dense);
  const prose = ['# Requirements', 'prefix\r\n'.repeat(1500),
    '### Requirement 1: Large body', '~~~md', 'note\r\n'.repeat(6000), '~~~',
    '**Acceptance Criteria**', '1. Preserve all source line numbers.'].join('\r\n');
  assert.ok(Buffer.byteLength(prose) < 65536);
  await writeFile(join(dense, 'requirements.md'), prose);
  const policy = {};
  const pricing = cli('status', '--binding', binding, '--spec', 'pricing');
  policy.pricing = { '1.1': { kind: 'file_sha256', path: 'output/price.txt',
    expected: digest('USD 60\n'), binding_sha256: pricing.requirements[0].criteria[0].binding_sha256 } };
  for (const checks of sizes) {
    const spec = 'distinct-' + checks;
    const directory = join(specs, spec);
    await mkdir(directory);
    const criteria = [];
    for (let index = 1; index <= checks; index++) {
      const path = 'output/job-' + spec + '/part-' + index + '/artifact.bin';
      const content = Buffer.alloc(summary.artifact_bytes);
      content[0] = index;
      await mkdir(join(workspace, path, '..'), { recursive: true });
      const file = await open(join(workspace, path), 'wx');
      try {
        await file.truncate(content.length);
        await file.write(content.subarray(0, 1), 0, 1, 0);
      } finally { await file.close(); }
      criteria.push({ path, expected: digest(content) });
    }
    await writeFile(join(directory, 'requirements.md'), '### Requirement 1: Check artifacts\n\n**Acceptance Criteria**\n\n' +
      criteria.map((_, index) => `${index + 1}. Check artifact ${index + 1}.`).join('\n'));
    const report = cli('status', '--binding', binding, '--spec', spec);
    policy[spec] = Object.fromEntries(report.requirements[0].criteria.map((criterion, index) =>
      [criterion.id, { kind: 'file_sha256', ...criteria[index], binding_sha256: criterion.binding_sha256 }]));
  }
  await writeFile(join(state, 'policy.json'), JSON.stringify(policy), { mode: 0o600 });
  cli('install', ...options, '--policy', join(state, 'policy.json'));
  const first = cli('verify', '--binding', binding, '--spec', 'pricing');
  const roots = comparison ? [['baseline', root], ['candidate', await realpath(comparison)]] : [['candidate', root]];
  for (const [label, directory] of roots) {
    const child = spawn(process.execPath, [join(directory, 'src/mcp.mjs'), binding], { stdio: ['pipe', 'pipe', 'inherit'] });
    const closed = once(child, 'close');
    const lines = createInterface({ input: child.stdout });
    let id = 0;
    async function rpc(method, params) {
      const pending = once(lines, 'line', { signal: AbortSignal.timeout(18000) });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n');
      const [line] = await pending;
      const found = JSON.parse(line);
      assert.equal(found.id, id);
      assert.ok(found.result, line);
      return found.result;
    }
    servers.push({ child, closed, label, rpc });
    await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {} });
  }
  async function measure(name, tool, spec, samples, check) {
    const records = Object.fromEntries(servers.map(({ label }) => [label, []]));
    for (let index = 0; index <= samples; index++) {
      for (const { rpc, label } of index % 2 ? [...servers].reverse() : servers) {
        const start = performance.now();
        const answer = await rpc('tools/call', { name: tool, arguments: { spec } });
        const ms = elapsed(start);
        const payload = answer.structuredContent;
        if (answer.isError) assert.equal(payload.message, 'Worker timed out.');
        else await check(payload, label);
        if (index || samples === 0) records[label].push({ ms, outcome: answer.isError ? 'timeout' : 'ok' });
      }
    }
    summary.workloads[name] = records;
  }
  if (samples) {
    const checkPricing = async result => assert.equal(result.requirements[0].receipt_id, first.record.id);
    await measure('single_receipt', 'kujo_spec_status', 'pricing', samples, checkPricing);
    const receiptTime = Number(first.record.id.slice(0, 13));
    const history = [];
    for (let index = 1; index < 200; index++) {
      const id = `${receiptTime - index}-${first.record.id.slice(14)}`;
      const record = { ...first.record, id };
      const file = join(evidence, id + '.json');
      history.push(file);
      await writeFile(file, JSON.stringify({ record, sha256: digest(JSON.stringify(record)) }), { mode: 0o600 });
    }
    await measure('history_200_receipts', 'kujo_spec_status', 'pricing', samples, checkPricing);
    await Promise.all(history.map(file => rm(file)));
    await measure('dense_markdown', 'kujo_spec_status', 'dense', samples, async (result, label) => {
      assert.equal(result.requirements.length, 1);
      assert.equal(result.requirements[0].criteria.length, 1);
      summary.dense_projection_sha256[label] = digest(JSON.stringify(result));
    });
    if (comparison) assert.equal(summary.dense_projection_sha256.baseline, summary.dense_projection_sha256.candidate);
  }
  for (const checks of sizes) {
    await measure('verify_' + checks + '_distinct', 'kujo_spec_verify', 'distinct-' + checks,
      checks === 36 ? 3 : samples, async ({ record }) => {
        assert.equal(record.checks.length, checks);
        assert.ok(Object.values(record.requirements[0].results).every(outcome => outcome === 'passed'));
        await rm(join(evidence, record.id + '.json'));
      });
  }
  console.log(JSON.stringify(summary, null, 2));
} finally {
  for (const { child } of servers) child.stdin.end();
  await Promise.all(servers.map(({ closed }) => closed));
  await rm(scratch, { recursive: true, force: true });
}
