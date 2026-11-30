import { realpath } from 'node:fs/promises';
import { join } from 'node:path';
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
  if (operation.action === 'run') {
    const selected = containedFile(workspace, input.mission_file);
    if (await realpath(selected) !== selected ||
        digest(await boundedFile(selected, 4194304)) !== context.controls.files.mission_file) {
      throw new Error('Factory mission file changed before launch.');
    }
    args.push(selected);
    if (operation.fixture) args.push(input.mode === 'fixture' ? '--fixture' : '--live');
  } else {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,159}$/.test(input.run_id)) throw new Error('Invalid canonical factory run ID.');
    args.push(input.run_id);
  }
  const command = operation.language === 'node' ? process.execPath : 'python3';
  const result = await run(command, args, undefined, { cwd: source, signal: context.signal,
    timeout: operation.action === 'run' ? 230000 : 10000, group: false, captureExit: true, environment: process.env });
  const report = lastJson(result.stdout);
  if (result.code !== 0) throw Object.assign(new Error('Canonical factory reported an incomplete or failed operation.'),
    { code: 'factory_command_failed', details: { exit_code: result.code, ...(report ? { structured: report } : {}) } });
  return { exit_code: result.code, ...(report ? { structured: report } : {}) };
}
