import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { readFile, readdir } from 'node:fs/promises';
import { arch, cpus, release, totalmem } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { createInterface } from 'node:readline';
import { root } from '../src/runtime.mjs';

const [binding, spec] = process.argv.slice(2);
if (!binding || !spec) throw new Error('Usage: node scripts/bench.mjs /absolute/binding.json spec-name');
const ms = value => Math.round(value * 10) / 10;
const start = performance.now();
const child = spawn(process.execPath, [join(root, 'src/mcp.mjs'), binding]);
const lines = createInterface({ input: child.stdout });
let id = 0;
async function call(method, params = {}) {
  const began = performance.now();
  const pending = once(lines, 'line');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n');
  const [line] = await pending;
  const { result } = JSON.parse(line);
  assert.ok(result);
  return { result, elapsed: ms(performance.now() - began) };
}
const bench = async (name, args) => {
  const times = [];
  for (let count = 0; count < 10; count++) {
    const { result, elapsed } = await call('tools/call', { name, arguments: args });
    assert.equal(result.structuredContent.ok, true, JSON.stringify(result));
    times.push(elapsed);
  }
  times.sort((a, b) => a - b);
  return { median: ms((times[4] + times[5]) / 2), worst: times[9] };
};
try {
  await call('initialize', { protocolVersion: '2025-11-25', capabilities: {} });
  const cold = ms(performance.now() - start);
  const list = await call('tools/list');
  const discovery = await bench('kujo_catalog_discover', { kind: 'factory' });
  const state = await bench('kujo_spec_status', { spec });
  const rss = spawnSync('/bin/ps', ['-o', 'rss=', '-p', String(child.pid)], { encoding: 'utf8' });
  const ability = list.result.tools.some(tool => tool.name === 'kujo_ability_list')
    ? await bench('kujo_ability_list', { query: 'workcell' }) : null;
  const skillRoot = join(root, 'power/skills');
  const skills = Object.fromEntries(await Promise.all((await readdir(skillRoot)).sort().map(async name =>
    [name, (await readFile(join(skillRoot, name, 'SKILL.md'))).length])));
  console.log(JSON.stringify({
    environment: { arch: arch(), os_release: release(), cpu: cpus()[0].model, memory_bytes: totalmem(), node: process.version },
    samples_per_tool: 10, cold_initialize_ms: cold, list_ms: list.elapsed, factory_discovery_ms: discovery,
    spec_status_ms: state, parent_idle_rss_kib: Number(rss.stdout.trim()),
    tool_count: list.result.tools.length, tool_list_json_bytes: Buffer.byteLength(JSON.stringify(list.result)),
    ability_discovery_ms: ability, power_skill_bytes: skills,
  }, null, 2));
} finally {
  child.stdin.end();
}
