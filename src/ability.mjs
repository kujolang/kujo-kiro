import { loopImageId } from './loop-ability.mjs';
import { readServices } from './service-abilities.mjs';
import { randomUUID } from 'node:crypto';
import { mkdir, realpath, stat } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { boundedFile, digest, failure, object, privateDirectory, root, run } from './runtime.mjs';

const lock = JSON.parse(await boundedFile(join(root, 'manifests/ability-adapter.json'), 8192));
const worker = join(root, 'src/ability-worker.mjs');
export const abilityProfiles = ['essentials', 'review', 'ship', 'full'];
const timeout = 245000;

function outside(path, workspace) {
  const rel = relative(workspace, path);
  if (!rel || (!rel.startsWith('../') && rel !== '..')) {
    throw new Error('Keep the Ability adapter and sources outside the workspace.');
  }
  return path;
}

export async function verifyAdapter(adapter) {
  await Promise.all(Object.entries(lock.sha256).map(async ([name, checksum]) => {
    const target = join(adapter, name);
    if (await realpath(target) !== target || digest(await boundedFile(target, 524288)) !== checksum) {
      throw new Error(`Use the trusted Kujo CMD source at ${lock.revision}.`);
    }
  }));
}

export async function loadAdapter(adapter, name) {
  return import(pathToFileURL(join(adapter, name)));
}

export async function executeAbility(config, action, input, signal) {
  if (config.enabled !== true || !config.ability) {
    return failure('ability_profile_disabled', 'Configure an Ability profile for this workspace from the terminal.');
  }
  const state = join(config.state, 'abilities');
  await privateDirectory(state);
  const privateHome = join(state, 'home');
  await privateDirectory(privateHome);
  const request = { action, config: config.ability, runtime: config.runtime, workspace: config.workspace, state, input };
  const output = await run(process.execPath, [worker], request, {
    cwd: config.workspace.path, signal, abortGrace: action === 'execute' ? 3000 : 0, timeout: action === 'execute' ? timeout : 15000,
    environment: { HOME: privateHome, KUJO_CMD_HOME: state, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', PATH: dirname(process.execPath) + ':/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin:/opt/homebrew/bin' },
  });
  return JSON.parse(output);
}

export async function workcellSocket(path, workspace) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.includes('\n')) {
    throw new Error('Workcell requires an absolute local Docker socket path.');
  }
  const physical = outside(await realpath(path), workspace);
  const info = await stat(physical);
  if (!info.isSocket() || info.uid !== process.getuid() || /[?#%\r\n]/.test(physical)) {
    throw new Error('Workcell requires an operator-owned local Docker socket.');
  }
  return physical;
}

export async function prepareAbility(config, { adapter, sources, profile, dockerSocket, services, browserCache, loopImage }) {
  if (!abilityProfiles.includes(profile)) throw new Error('Choose the essentials, review, ship or full Ability profile.');
  const previous = config.ability || {};
  if (!adapter && !previous.adapter) throw new Error('Supply --ability-adapter for the first setup.');
  if (!sources && !previous.sourceRoot) throw new Error('Supply --ability-sources for the first setup.');
  const adapterPath = outside(await realpath(adapter || previous.adapter), config.workspace.path);
  const sourceRoot = outside(await realpath(sources || previous.sourceRoot), config.workspace.path);
  await verifyAdapter(adapterPath);
  const state = join(config.state, 'abilities');
  await mkdir(state, { mode: 0o700, recursive: true });
  await privateDirectory(state);
  const home = join(state, 'home');
  await mkdir(home, { mode: 0o700, recursive: true });
  await privateDirectory(home);

  const socket = dockerSocket === 'off' ? undefined
    : dockerSocket ? await workcellSocket(dockerSocket, config.workspace.path) : previous.dockerSocket;
  const serviceFile = services === 'off' ? undefined
    : services ? outside(await realpath(services), config.workspace.path) : previous.serviceFile;
  await readServices(serviceFile);
  const cache = browserCache === 'off' ? undefined
    : browserCache ? outside(await realpath(browserCache), config.workspace.path) : previous.browserCache;
  if (cache && !(await stat(cache)).isDirectory()) throw new Error('Use an existing Playwright browser cache directory.');
  const image = loopImage === 'off' ? undefined : loopImage ? loopImageId(loopImage) : previous.loopImage;
  const same = previous.loopImage === image && previous.browserCache === cache && previous.serviceFile === serviceFile && previous.dockerSocket === socket && previous.adapter === adapterPath && previous.sourceRoot === sourceRoot &&
    previous.profile === profile && previous.revision === lock.revision;
  const next = { ...(image ? { loopImage: image } : {}), ...(cache ? { browserCache: cache } : {}), ...(serviceFile ? { serviceFile } : {}), ...(socket ? { dockerSocket: socket } : {}), adapter: adapterPath, sourceRoot, profile, revision: lock.revision,
    epoch: same && previous.epoch ? previous.epoch : randomUUID() };
  const result = await executeAbility({ ...config, enabled: true, ability: next }, 'list', {});
  if (!result.ok) throw new Error(result.message || 'Could not load the configured Ability profile.');
  return next;
}

export function abilityInput(value) {
  if (!object(value) || !object(value.input) || typeof value.id !== 'string' || value.id.length > 128 ||
      typeof value.invocation !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(value.invocation) ||
      Object.keys(value).some(key => !['id', 'input', 'invocation'].includes(key))) {
    throw new Error('Supply id, invocation and object input in the Ability request.');
  }
  if (Buffer.byteLength(JSON.stringify(value.input)) > 16384) throw new Error('Ability input exceeds 16 KiB.');
  return value;
}

export function containedFile(base, path) {
  const target = resolve(base, path);
  const rel = relative(base, target);
  if (!rel || rel.startsWith('../') || rel === '..') throw new Error('Ability input file must be inside the workspace.');
  return target;
}
