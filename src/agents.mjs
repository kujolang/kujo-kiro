import { realpath } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { boundedFile, worker } from './runtime.mjs';

const namePattern = /^[a-z][a-z0-9-]{0,60}\.[a-z][a-z0-9-]{0,60}$/;
const safe = /^[a-z][a-z0-9-]{0,60}$/;
const json = value => JSON.stringify(value, null, 2) + '\n';

async function data(base, resource, limit) {
  const file = join(base, resource);
  if (await realpath(file) !== file) throw new Error('Agent Registry entries must use plain local files.');
  return boundedFile(file, limit);
}

export async function projectAgents(config, selections, registry, delegations) {
  if (!registry) throw new Error('Supply --agent-registry with a trusted Kujo Agent Registry checkout.');
  const base = await realpath(registry);
  const rel = relative(config.workspace.path, base);
  if (!rel || (rel !== '..' && !rel.startsWith('../'))) throw new Error('Agent Registry must be outside the workspace.');
  const index = JSON.parse(await data(base, 'agent-registry.json', 131072));
  if (index.schema !== 'kujo.agent.registry/v1' || !Array.isArray(index.agents)) throw new Error('Invalid Kujo Agent Registry.');
  const rows = new Map();
  for (const selection of new Set(selections.split(','))) {
    const team = selection.startsWith('team:') ? selection.slice(5) : null;
    if (team ? !safe.test(team) : !namePattern.test(selection)) throw new Error('Invalid agent or team selection.');
    const matched = index.agents.filter(agent => team ? agent.package === team : agent.id === selection);
    if (!matched.length) throw new Error('Agent or team was not found in the Kujo Agent Registry.');
    for (const agent of matched) rows.set(agent.id, agent);
  }
  const delegate = [...new Set((delegations || '').split(',').filter(Boolean))];
  if (delegate.length && (!rows.has('chain.general-commander') ||
      delegate.some(id => id === 'chain.general-commander' || !rows.has(id) || !id.startsWith('chain.')))) {
    throw new Error('Explicit delegation requires General Commander and selected Chain of Command specialists in the same install.');
  }
  const files = [];
  const unsupported = [];
  for (const agent of rows.values()) {
    if (!namePattern.test(agent.id) || typeof agent.path !== 'string' ||
        !agent.path.split('/').every(part => safe.test(part))) throw new Error('Invalid canonical agent reference.');
    const manifest = JSON.parse(await data(base, agent.path + '/manifest.json', 65536));
    if (manifest.contract?.agent !== 'AGENT.md') throw new Error('Unsupported canonical agent prompt contract.');
    const instructions = (await data(base, agent.path + '/AGENT.md', 32768)).toString();
    const input = { id: agent.id, manifest, instructions,
      delegates: agent.id === 'chain.general-commander' ? delegate : [] };
    const result = await worker(config.runtime, 'agent.kujo', input, {});
    if (!result.ok) throw new Error(`Agent ${agent.id} requires a native mapping for its canonical permission or capability contract.`);
    files.push(['agents', result.name + '.json', Buffer.from(json(result.profile))]);
    unsupported.push({ id: result.source_agent, configured_delegates: result.delegates, ...result.unsupported });
  }
  return { files, unsupported };
}
