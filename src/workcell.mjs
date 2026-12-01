import { lastJson } from './dispatch-ability.mjs';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { containedFile, workcellSocket } from './ability.mjs';
import { boundedFile, digest, run } from './runtime.mjs';

const names = {
  'kujo.workcell.definition.validate': 'validate',
  'kujo.workcell.definition.inspect': 'inspect',
  'kujo.workcell.definition.run': 'run',
  'kujo.workcell.runtime.doctor': 'doctor',
};

export function workcellEntries(matrix) {
  return matrix.abilities.filter(row => Object.hasOwn(names, row.id)).map(row => {
    const source = row.source_variants.find(variant => variant.repository === 'kujo-hermes');
    return { definition: source.definition, adapter: 'workcell', source: 'workcell',
      tool: { name: row.id.replaceAll('.', '_'), description: row.title } };
  });
}

function validateIsolatedRun(config) {
  const runtime = config.runtime;
  if (config.version !== 1 || config.network?.mode !== 'none' ||
      !['docker', 'podman'].includes(runtime?.backend) || runtime.build_context ||
      config.filesystem?.read_only_root !== true || !Array.isArray(config.secrets) || config.secrets.length ||
      !Array.isArray(config.environment?.allow) || config.environment.allow.length ||
      Object.keys(config.environment?.set || {}).length ||
      Object.values(config.integrations || {}).some(item => item?.enabled) ||
      !Number.isSafeInteger(config.resources?.timeout_ms) || config.resources.timeout_ms > 180000 ||
      config.cleanup?.keep_failed || config.receipt?.path !== '.workcell/runs') {
    throw Object.assign(new Error('Use a local v1 Workcell definition with no network, secrets, host integrations or image builds.'),
      { code: 'workcell_policy_denied' });
  }
}

export async function workcell(source, runtime, workspace, state, input, context, dockerSocket) {
  const service = names[context.definition.id];
  const launcher = join(source, 'bin', 'workcell');
  if (await realpath(launcher) !== launcher) throw new Error('Workcell launcher must be a regular local file.');
  const args = [launcher, service];
  let privateInput;
  try {
    if (service !== 'doctor') {
      let file = containedFile(workspace, input.file);
      if (await realpath(file) !== file) throw new Error('Workcell definition must stay within the workspace.');
      if (service === 'run') {
        const bytes = await boundedFile(file, 4194304);
        if (digest(bytes) !== context.controls.files?.file) throw new Error('Workcell definition changed before launch.');
        validateIsolatedRun(JSON.parse(bytes));
        privateInput = await mkdtemp(join(state, 'workcell-'));
        file = join(privateInput, 'definition.json');
        await writeFile(file, bytes, { flag: 'wx', mode: 0o600 });
      }
      args.push('--file', file);
    }
    if (service === 'inspect') args.push('--summary');
    if (service === 'run') args.push('--repo', workspace, '--no-pull', '--summary');
    if (service === 'doctor') args.push('--json');
    const host = dockerSocket ? 'unix://' + await workcellSocket(dockerSocket, workspace) : undefined;
    const { code, stdout } = await run('/bin/bash', args, undefined, { cwd: workspace, signal: context.signal,
      timeout: 220000, group: false, captureExit: true,
      environment: { ...process.env, ...(host ? { DOCKER_HOST: host } : {}),
        ...(context.workcellTemp ? { TMPDIR: context.workcellTemp } : {}), KUJO: runtime, KUJO_ISOLATED_IMPORTS: '1' } });
    const structured = lastJson(stdout);
    if (code !== 0) throw Object.assign(new Error('Workcell did not complete the requested operation.'), {
      code: 'workcell_command_failed', details: { exit_code: code, ...(structured ? { structured } : {}) },
    });
    return { exit_code: code, ...(structured ? { structured } : {}) };
  } finally {
    if (privateInput) await rm(privateInput, { recursive: true, force: true });
  }
}
