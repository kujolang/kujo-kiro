import { projectAgents } from './agents.mjs';
import { configureConnectors, serverName } from './connectors.mjs';
import { createInterface } from 'node:readline/promises';
import { randomUUID } from 'node:crypto';
import { mkdir, realpath, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  absoluteFile, bindingBytes, boundedFile, checkEval, checkRuntime, digest, identity, object,
  privateDirectory, root, settingsBytes, slug, validatePolicy, version,
} from './runtime.mjs';
import { binding, publicError, service } from './workspace.mjs';

const entry = name => join(root, 'src', name);
const json = value => JSON.stringify(value, null, 2) + '\n';
const runtimeConfig = (command, args) => ({ command, args, disabled: false });
const absent = error => error.code === 'ENOENT';
const optional = async (path, limit = settingsBytes, own = false) => {
  try { return await boundedFile(path, limit, own); }
  catch (error) { if (!absent(error)) throw error; return null; }
};

async function directory(path, mode = 0o755) {
  try { await mkdir(path, { mode }); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  const info = await stat(path);
  if (await realpath(path) !== path || !info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o022)) {
    throw new Error('Configuration directories must be local, operator-owned, and protected against other users writing.');
  }
}

async function atomic(path, before, data, mode = 0o600) {
  const scratch = path + '.' + randomUUID();
  try {
    if (data !== null) await writeFile(scratch, data, { flag: 'wx', mode });
    const current = await optional(path);
    if ((before === null) !== (current === null) || before && !before.equals(current)) {
      throw new Error('Configuration changed while preparing the update.');
    }
    if (data === null) { if (current) await unlink(path); }
    else await rename(scratch, path);
  } finally {
    await rm(scratch, { force: true });
  }
}

function bashQuote(path) { return "'" + path.replaceAll("'", "'\\''") + "'"; }

function outside(value, workspace) {
  const path = absoluteFile(resolve(value));
  const rel = relative(workspace.path, path);
  if (rel === '' || (rel !== '..' && !rel.startsWith('../'))) throw new Error('Keep operator state and dependencies outside the workspace.');
  return path;
}

async function assets(values, path) {
  const files = [];
  if (values.steering) {
    for (const kind of [...new Set(values.steering.split(','))]) {
      if (!['verification', 'accountability'].includes(kind)) throw new Error('Use verification or accountability steering.');
      const name = 'kujo-' + kind + '.md';
      files.push(['steering', name, await boundedFile(join(root, 'assets', 'steering', name), 8192)]);
    }
  }
  if (values.hook) {
    for (const trigger of [...new Set(values.hook.split(','))]) {
      if (!['PreTaskExecution', 'PostTaskExecution', 'PostFileSave', 'PostFileCreate'].includes(trigger)) {
        throw new Error('Unknown supported hook trigger.');
      }
      if (!slug.test(values.spec || '')) throw new Error('Hooks require an explicit --spec folder.');
      const command = [process.execPath, entry('cli.mjs'), 'hook-check', '--binding', path, '--spec', values.spec].map(bashQuote).join(' ');
      const data = { version: 'v1', hooks: [{ name: 'kujo-' + trigger, trigger, timeout: 12,
        ...(['PostFileSave', 'PostFileCreate'].includes(trigger) ? { matcher: '[/\\\\]specs[/\\\\]' + values.spec + '[/\\\\](requirements|design|tasks)\\.md$' } : {}),
        action: { type: 'command', command } }] };
      files.push(['hooks', 'kujo-' + trigger.toLowerCase() + '.json', Buffer.from(json(data))]);
    }
  }
  return files;
}

async function configure(mode, values) {
  if (!values.workspace) throw new Error('Specify --workspace explicitly.');
  const workspace = await identity(values.workspace);
  const base = values['state-directory'] ? await realpath(values['state-directory']) : await realpath(homedir());
  if (values['state-directory']) await privateDirectory(base);
  const storage = outside(join(base, values['state-directory'] ? 'workspaces' : '.kujo-kiro'), workspace);
  await directory(storage, 0o700);
  await privateDirectory(storage);
  const state = join(storage, digest(JSON.stringify(workspace)));
  await directory(state, 0o700);
  await privateDirectory(state);
  const lock = join(state, 'configure.lock');
  await mkdir(lock, { mode: 0o700 });
  try {
    const path = join(state, 'binding.json');
    const existing = await optional(path, bindingBytes, true);
    const previous = existing ? await binding(path) : null;
    if (mode === 'uninstall' && !previous) return { ok: true, removed: false };
    if (mode === 'uninstall' && previous.enabled !== false) {
      previous.enabled = false;
      if (previous.ability) previous.ability.epoch = randomUUID();
      await atomic(path, existing, JSON.stringify(previous));
    }
    const key = 'kujo-kiro';
    const config = previous || { schema: 'kujo.kiro.binding/v1', state, workspace, bindings: {}, assets: {} };
    const mcp = join(workspace.path, '.kiro', 'settings', 'mcp.json');
    await directory(join(workspace.path, '.kiro'));
    await directory(join(workspace.path, '.kiro', 'settings'));
    const before = await optional(mcp);
    if (before) {
      const info = await stat(mcp);
      if (info.uid !== process.getuid() || (info.mode & 0o022)) throw new Error('Kiro MCP configuration must be operator-owned and protected from writes by other users.');
    }
    const document = before ? JSON.parse(before) : { mcpServers: {} };
    if (!object(document) || !object(document.mcpServers)) throw new Error('Expected a strict JSON Kiro MCP configuration with mcpServers.');
    const changes = [];
    let agentProjections = [];
    const nameCheck = (name, replacement, owned) => {
      if (Object.hasOwn(document.mcpServers, name) &&
          JSON.stringify(document.mcpServers[name]) !== JSON.stringify(owned) &&
          JSON.stringify(document.mcpServers[name]) !== JSON.stringify(replacement)) {
        throw new Error(`Kiro MCP server "${name}" is user-managed or has changed.`);
      }
    };

    if (mode === 'install') {
      if (!previous && !values.kujo) throw new Error('Supply --kujo /absolute/path/to/kujo.');
      if (values.kujo) config.runtime = outside(await realpath(values.kujo), workspace);
      await checkRuntime(config.runtime);
      if (values.eval) config.eval = outside(await realpath(values.eval), workspace);
      if (config.eval) await checkEval(config.eval);
      if (values.policy) {
        const policyPath = outside(await realpath(values.policy), workspace);
        config.bindings = validatePolicy(JSON.parse(await boundedFile(policyPath, 65536, true)));
      }
      if (values['ability-profile'] === 'off') delete config.ability;
      else if (values['ability-profile'] || values['ability-adapter'] || values['ability-sources'] || values['workcell-docker-socket'] || values['ability-services'] || values['factory-browser-cache'] || values['loop-workcell-image']) {
        const { prepareAbility } = await import('./ability.mjs');
        config.ability = await prepareAbility(config, { profile: values['ability-profile'] || config.ability?.profile || 'essentials',
          adapter: values['ability-adapter'], sources: values['ability-sources'], dockerSocket: values['workcell-docker-socket'], services: values['ability-services'], browserCache: values['factory-browser-cache'], loopImage: values['loop-workcell-image'] });
      }
      await directory(join(state, 'evidence'), 0o700);
      await privateDirectory(join(state, 'evidence'));
      const registration = runtimeConfig(process.execPath, [entry('mcp.mjs'), path]);
      nameCheck(key, registration, config.registration);
      config.registration = registration;
      config.enabled = true;
      document.mcpServers[key] = registration;
      if (values['review-gateway']) {
        const gateway = outside(await realpath(values['review-gateway']), workspace);
        if (basename(gateway) !== 'kujo-cursor') throw new Error('Use the trusted upstream bin/kujo-cursor path.');
        const review = runtimeConfig(gateway, ['mcp', '--workspace', workspace.path]);
        nameCheck('kujo-review', review, config.review);
        config.review = review;
        document.mcpServers['kujo-review'] = review;
      }
      const connectors = await configureConnectors(workspace.path, config.connectors, values);
      const connectorRegistrations = {};
      for (const name of new Set([...Object.keys(connectors), ...Object.keys(config.connectorRegistrations || {})])) {
        const server = serverName(name);
        const replacement = connectors[name] ? runtimeConfig(process.execPath, [entry('canonical-mcp.mjs'), path, name]) : undefined;
        nameCheck(server, replacement, config.connectorRegistrations?.[name]);
        if (replacement) {
          connectorRegistrations[name] = replacement;
          document.mcpServers[server] = replacement;
        } else delete document.mcpServers[server];
      }
      config.connectors = connectors;
      config.connectorRegistrations = connectorRegistrations;
      const optionalAssets = await assets(values, path);
      if (values['delegate-to'] && !values.agents) throw new Error('Select --agents when adding delegation.');
      if (values.agents) {
        const projected = await projectAgents(config, values.agents, values['agent-registry'], values['delegate-to']);
        optionalAssets.push(...projected.files);
        agentProjections = projected.unsupported;
      }
      for (const [type, name, data] of optionalAssets) {
        const folder = join(workspace.path, '.kiro', type);
        await directory(folder);
        const target = join(folder, name);
        const current = await optional(target);
        const hash = digest(data);
        const assetKey = type + '/' + name;
        if (current && hash !== digest(current) && config.assets[assetKey] !== digest(current)) {
          throw new Error(`Optional asset "${assetKey}" is user-managed or has changed.`);
        }
        if (!current || hash !== digest(current)) changes.push([target, current, data]);
        if (!current || config.assets[assetKey]) config.assets[assetKey] = hash;
      }
    } else {
      for (const [name, owned] of [[key, config.registration], ['kujo-review', config.review],
        ...Object.entries(config.connectorRegistrations || {}).map(([name, owned]) => [serverName(name), owned])]) {
        if (!owned) continue;
        nameCheck(name, undefined, owned);
        delete document.mcpServers[name];
      }
      for (const [asset, hash] of Object.entries(config.assets)) {
        if (!/^(steering|hooks|agents)\/kujo-[a-z0-9-]+\.(md|json)$/.test(asset)) throw new Error('Invalid owned asset path.');
        const target = join(workspace.path, '.kiro', asset);
        if (await realpath(join(target, '..')).catch(() => null) !== join(target, '..')) continue;
        const current = await optional(target);
        if (current && digest(current) === hash) changes.push([target, current, null]);
      }
    }
    const nextBinding = mode === 'install' ? Buffer.from(json(config)) : null;
    if (nextBinding?.length > bindingBytes) throw new Error('Workspace binding exceeds 64 KiB. Reduce the policy or optional assets.');
    const updated = Buffer.from(json(document));
    if (updated.length > settingsBytes) throw new Error('Kiro MCP configuration exceeds 128 KiB after the update.');
    if (!before?.equals(updated)) await atomic(mcp, before, updated, before ? (await stat(mcp)).mode & 0o777 : 0o600);
    for (const change of changes) await atomic(...change, 0o644);
    if (nextBinding && !existing?.equals(nextBinding)) await atomic(path, existing, nextBinding);
    return { ok: true, mode, workspace: workspace.path, binding: path,
      evidence: join(state, 'evidence'), registered: mode === 'install', release: version, agent_projections: agentProjections };
  } finally {
    await rm(lock, { recursive: true, force: true });
  }
}

async function interruptible(operation) {
  const controller = new AbortController();
  const stop = code => {
    process.exitCode = code;
    controller.abort();
  };
  const interrupt = () => stop(130);
  const terminate = () => stop(143);
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', terminate);
  try {
    return await operation(controller.signal);
  } finally {
    process.removeListener('SIGINT', interrupt);
    process.removeListener('SIGTERM', terminate);
  }
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === '--help') {
    console.log('kujo-kiro install|uninstall --workspace PATH [--kujo PATH] [--eval PATH] [--policy PATH] [--ability-profile PROFILE]\n' +
      'kujo-kiro doctor|status|contract|export-spec|factory-draft|verify|evidence --binding PATH [--spec ID] [--requirement ID] [--id RECEIPT]\n' +
      'kujo-kiro ability-list|ability-inspect|ability-plan|ability-approve|ability-execute|ability-receipt --binding PATH');
    return;
  }
  const { values } = parseArgs({ args, options: Object.fromEntries([
    'agent-registry', 'agents', 'delegate-to', 'pack', 'software-factory', 'factory-grant', 'factory-actions', 'collaboration', 'collaboration-db', 'collaboration-workspace',
    'ability-profile', 'ability-adapter', 'ability-sources', 'ability-services', 'factory-browser-cache', 'loop-workcell-image', 'workcell-docker-socket', 'request', 'plan-digest', 'approval-id', 'query',
    'workspace', 'kujo', 'eval', 'policy', 'state-directory', 'review-gateway', 'steering', 'hook', 'binding', 'spec', 'requirement', 'id',
  ].map(name => [name, { type: 'string' }])) });
  if (['install', 'uninstall'].includes(command)) {
    console.log(json(await configure(command, values)).trimEnd());
    return;
  }
  if (['ability-list', 'ability-inspect', 'ability-plan', 'ability-approve', 'ability-execute', 'ability-receipt'].includes(command)) {
    const call = service(values.binding);
    const input = { id: values.id, query: values.query, surface: 'cli',
      planDigest: values['plan-digest'], approvalId: values['approval-id'] };
    if (['ability-plan', 'ability-approve', 'ability-execute'].includes(command)) {
      input.request = JSON.parse(await boundedFile(absoluteFile(values.request), 32768));
    }
    if (command === 'ability-approve') {
      if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Approve from an interactive terminal.');
      const preview = await call('ability-plan', input);
      if (!preview.ok || preview.plan.plan_digest !== input.planDigest || !preview.plan.approval_required) {
        throw new Error('Review a fresh, effectful Ability plan and supply its digest.');
      }
      const terminal = createInterface({ input: process.stdin, output: process.stdout });
      try {
        console.log(json({ ...preview.plan, input: input.request.input }).trimEnd());
        if (await terminal.question('Type approve to authorize this invocation: ') !== 'approve') {
          throw new Error('Ability approval declined.');
        }
      } finally { terminal.close(); }
    }
    const result = await interruptible(signal => call(command, input, signal));
    console.log(json(result).trimEnd());
    if (result.ok === false) process.exitCode ||= 1;
    return;
  }
  if (!['doctor', 'status', 'contract', 'export-spec', 'factory-draft', 'verify', 'evidence', 'hook-check'].includes(command)) throw new Error('Unknown command.');
  const operation = command === 'hook-check' ? 'status' : command;
  let result;
  try {
    const input = { spec: values.spec, requirement: values.requirement, id: values.id,
      pack: values.pack ? absoluteFile(values.pack) : '' };
    result = await interruptible(signal => service(values.binding)(operation, input, signal));
  } catch (error) { result = publicError(error); }
  if (command === 'hook-check' && result.ok) {
    const counts = {};
    for (const row of result.requirements) counts[row.status] = (counts[row.status] || 0) + 1;
    result = { spec: result.spec, source: 'kiro_hook_observation', states: counts };
  }
  console.log(json(result).trimEnd());
  if (result.ok === false) process.exitCode ||= 1;
}

main().catch(error => { console.error(error instanceof SyntaxError ? 'Invalid JSON configuration.' : error.message); process.exitCode ||= 1; });
