import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { digest, root } from '../src/runtime.mjs';

const [kujo, evalPath] = process.argv.slice(2);
if (!kujo || !evalPath) throw new Error('Usage: node scripts/demo.mjs /absolute/kujo /absolute/eval');
const directory = await realpath(await mkdtemp(join(tmpdir(), 'kujo-kiro-demo-')));
const workspace = join(directory, 'workspace');
const state = join(directory, 'state');
const timings = {};
try {
  await cp(join(root, 'examples/pricing'), workspace, { recursive: true });
  await mkdir(state, { mode: 0o700 });
  const run = (label, ...args) => {
    const start = performance.now();
    const result = spawnSync(process.execPath, [join(root, 'src/cli.mjs'), ...args], { encoding: 'utf8' });
    timings[label] = Math.round(performance.now() - start);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return JSON.parse(result.stdout);
  };
  const flags = ['--workspace', workspace, '--state-directory', state];
  const installed = run('install', 'install', ...flags, '--kujo', kujo, '--eval', evalPath);
  const spec = ['--binding', installed.binding, '--spec', 'pricing'];
  const initial = run('inspect', 'status', ...spec);
  const path = 'output/price.txt';
  const expected = digest('USD 60\n');
  const bindings = {
    '1.1': { kind: 'file_sha256', path, expected },
    '2.1': { kind: 'executable_test' }, '2.2': { kind: 'human_review' },
  };
  async function policy(report) {
    const fields = Object.fromEntries(report.requirements.flatMap(row => row.criteria.map(item => [item.id, item.binding_sha256])));
    const pricing = Object.fromEntries(Object.entries(bindings).map(([key, value]) =>
      [key, { ...value, binding_sha256: fields[key] }]));
    const file = join(state, 'policy.json');
    await writeFile(file, JSON.stringify({ pricing }), { mode: 0o600 });
    run('policy_install', 'install', ...flags, '--policy', file);
  }
  await policy(initial);
  const passReceipt = run('verify_pass', 'verify', ...spec, '--requirement', '1');
  const passed = run('inspect_pass', 'status', ...spec);
  await writeFile(join(workspace, path), 'USD 75\n');
  const changed = run('inspect_changed_artifact', 'status', ...spec);
  const failReceipt = run('verify_fail', 'verify', ...spec, '--requirement', '1');
  const failed = run('inspect_fail', 'status', ...spec);
  const requirement = join(workspace, '.kiro/specs/pricing/requirements.md');
  await writeFile(requirement, (await readFile(requirement, 'utf8')).replace('approved price bytes', 'approved decimal price bytes'));
  const revised = run('inspect_changed_requirement', 'status', ...spec);
  await writeFile(join(workspace, path), 'USD 60\n');
  await policy(revised);
  const newReceipt = run('reverify', 'verify', ...spec);
  const finalState = run('inspect_after_reverification', 'status', ...spec);
  const hook = run('hook_check', 'hook-check', ...spec);
  assert.equal(passed.requirements[0].status, 'verified');
  assert.equal(changed.requirements[0].status, 'verification_stale');
  assert.equal(failed.requirements[0].status, 'verification_failed');
  assert.equal(revised.requirements[0].status, 'verification_stale');
  assert.deepEqual(revised.stale_bindings, ['1.1']);
  assert.equal(finalState.requirements[0].status, 'verified');
  const summary = item => ({ status: item.requirements[0].status, receipt_id: item.requirements[0].receipt_id });
  console.log(JSON.stringify({
    scenarios: { initial: summary(initial), passed: summary(passed), changed_artifact: summary(changed),
      failed: summary(failed), changed_requirement: summary(revised), reverified: summary(finalState), hook },
    receipts: [passReceipt, failReceipt, newReceipt], elapsed_ms: timings,
  }, null, 2));
} finally {
  await rm(directory, { recursive: true, force: true });
}
