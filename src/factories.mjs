import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { containedFile } from './ability.mjs';
import { lastJson } from './dispatch-ability.mjs';
import { boundedFile, digest, run } from './runtime.mjs';

const factories = [
  { key: 'webops', directory: 'webops-factory', entry: 'src/factory.py', language: 'python', verify: true, fixture: true },
  { key: 'publishing', directory: 'publishing-house-factory', entry: 'src/factory.py', language: 'python', verify: true },
  { key: 'product-launch', directory: 'product-launch-factory', entry: 'src/launch.py', language: 'python', verify: true },
  { key: 'videoops', directory: 'videoops-factory', entry: 'bin/videoops-factory.mjs', language: 'node' },
];
const operations = factories.flatMap(factory => (factory.verify ? ['run', 'verify'] : ['run'])
  .map(action => ({ ...factory, action, id: `kujo.kiro.factory.${factory.key}.${action}` })));

export function factoryEntries() {
  return operations.map(specification => {
    const { id, action, directory, fixture } = specification;
    const write = action === 'run';
    const properties = write ? { mission_file: { type: 'string', minLength: 1, maxLength: 4096 } }
      : { run_id: { type: 'string', minLength: 1, maxLength: 160 } };
    if (fixture && write) properties.mode = { type: 'string', enum: ['fixture', 'live'] };
    const title = `${directory} ${action}`;
    return { definition: { schema: 'kujo.ability/v1', id, version: '1.0.0', title,
      description: `Invoke the canonical local ${directory} ${action} command.`,
      input_schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
      output_schema: { type: 'object', additionalProperties: true },
      effects: write ? [{ kind: 'write', resource: 'kujo.factory.artifacts' }, { kind: 'external', resource: 'kujo.factory.controller' }]
        : [{ kind: 'read', resource: 'kujo.factory.evidence' }], idempotency: { mode: write ? 'keyed' : 'intrinsic' } },
    adapter: 'factory', source: directory, tool: { name: id.replaceAll('.', '_'), description: title } };
  });
}

export async function factoryCommand(source, workspace, input, context) {
  const operation = operations.find(entry => entry.id === context.definition.id);
  const script = join(source, operation.entry);
  if (await realpath(script) !== script) throw new Error('Factory entry point must be a plain local file.');
  const args = [script, operation.action];
  let privateMission;
  if (operation.action === 'run') {
    const selected = containedFile(workspace, input.mission_file);
    const bytes = await boundedFile(selected, 4194304);
    if (await realpath(selected) !== selected || digest(bytes) !== context.controls.files.mission_file) {
      throw new Error('Factory mission file changed before launch.');
    }
    if (operation.fixture) {
      const mission = JSON.parse(bytes);
      if (typeof mission.site !== 'string' || !mission.site || isAbsolute(mission.site)) {
        throw Object.assign(new Error('Use a workspace-relative WebOps site directory.'), { code: 'factory_site_outside_workspace' });
      }
      mission.site = await context.paths.safeExistingDirectory(workspace, resolve(dirname(selected), mission.site));
      privateMission = { contents: JSON.stringify(mission), mode: input.mode === 'fixture' ? '--fixture' : '--live' };
    } else {
      args.push(selected);
    }
  } else {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,159}$/.test(input.run_id)) throw new Error('Invalid canonical factory run ID.');
    args.push(input.run_id);
  }
  const command = operation.language === 'node' ? process.execPath : 'python3';
  let temporary;
  let result;
  try {
    if (privateMission) {
      temporary = await mkdtemp(join(context.state, 'webops-mission-'));
      const file = join(temporary, 'mission.json');
      await writeFile(file, privateMission.contents, { flag: 'wx', mode: 0o600 });
      args.push(file, privateMission.mode);
    }
    const browser = context.browserCache && operation.fixture ? { PLAYWRIGHT_BROWSERS_PATH: context.browserCache } : {};
    result = await run(command, args, undefined, { cwd: source, signal: context.signal,
      timeout: operation.action === 'run' ? 230000 : 10000, group: false, captureExit: true,
      environment: { ...process.env, ...browser } });
  } finally {
    if (temporary) await rm(temporary, { force: true, recursive: true });
  }
  const firstObject = result.stdout.indexOf('\n{');
  const report = lastJson(operation.fixture && firstObject >= 0 ? result.stdout.slice(firstObject + 1) : result.stdout);
  if (result.code !== 0) throw Object.assign(new Error('Canonical factory reported an incomplete or failed operation.'),
    { code: 'factory_command_failed', details: { exit_code: result.code, ...(report ? { structured: report } : {}) } });
  return { exit_code: result.code, ...(report ? { structured: report } : {}),
    ...(operation.fixture && typeof report?.id === 'string' ? { run_id: report.id } : {}) };
}
