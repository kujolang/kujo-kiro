import { realpath } from 'node:fs/promises';
import { containedFile } from './ability.mjs';
import { lastJson } from './dispatch-ability.mjs';
import { boundedFile, digest, run, runtimeVersion } from './runtime.mjs';

const commands = {
  'kujo.runtime.version.inspect': ['--version'],
  'kujo.runtime.source.check': ['check', '--json'],
  'kujo.runtime.source.run': ['run', '--untrusted', '--isolated-imports'],
  'kujo.hermes.format.execute': ['format', '--write', '--json'],
  'kujo.hermes.lint.execute': ['lint', '--json'],
  'kujo.hermes.lsp.complete.execute': ['lsp-complete', '--json'],
  'kujo.hermes.lsp.diagnostics.execute': ['lsp-diagnostics', '--json'],
};

export function runtimeEntries(matrix) {
  return matrix.abilities.filter(row => Object.hasOwn(commands, row.id)).map(row => {
    const source = row.source_variants.find(variant => variant.repository === 'kujo-hermes');
    const definition = { ...source.definition, output_schema: { ...source.definition.output_schema, type: 'object' } };
    return { definition, sourceDefinition: source.definition,
      adapter: 'runtime', tool: { name: row.id.replaceAll('.', '_'), description: row.title } };
  });
}

export async function runtimeAbility(runtime, workspace, input, context) {
  const id = context.definition.id;
  const args = [...commands[id]];
  if (id === 'kujo.hermes.lsp.complete.execute') args.push('--line', String(input.line), '--column', String(input.column));
  if (Object.hasOwn(input, 'file')) {
    const file = containedFile(workspace, input.file);
    if (!file.endsWith('.kujo') || await realpath(file) !== file ||
        digest(await boundedFile(file, 4194304)) !== context.controls.files.file) {
      throw new Error('Kujo source file must be a reviewed, regular .kujo file in this workspace.');
    }
    args.push(file);
  }
  const result = await run(runtime, args, undefined, { cwd: workspace, signal: context.signal, timeout: 10000,
    group: false, captureExit: true, environment: process.env });
  if (id === 'kujo.runtime.version.inspect') {
    if (result.code !== 0 || result.stdout.trim() !== `kujo ${runtimeVersion}`) throw new Error('Unexpected Kujo runtime version.');
    return { exit_code: 0, structured: { runtime_version: runtimeVersion } };
  }
  const structured = lastJson(result.stdout);
  if (result.code !== 0) throw Object.assign(new Error('Canonical Kujo command reported an error.'), {
    code: 'runtime_check_failed', details: { exit_code: result.code, ...(structured ? { structured } : {}) },
  });
  return { exit_code: 0, ...(structured ? { structured } : {}), stdout: result.stdout };
}
