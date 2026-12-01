import { join } from 'node:path';
import { root, run } from './runtime.mjs';
import { lastJson } from './dispatch-ability.mjs';

const ids = ['kujo.foreman.verification.plan', 'kujo.foreman.release.judge'];

export function foremanEntries(matrix) {
  return matrix.abilities.filter(row => ids.includes(row.id)).map(row => ({
    definition: row.source_variants.find(variant => variant.repository === 'kujo-foreman').definition,
    adapter: 'foreman', source: 'kujo-foreman', tool: { name: row.id.replaceAll('.', '_'), description: row.title },
  }));
}

export async function foreman(source, runtime, input, context) {
  const result = await run(runtime, ['run', '--interpreter', '--isolated-imports', '--untrusted',
    '--allow-fs-read', join(root, 'src', 'foreman.kujo')], { id: context.definition.id, input },
  { cwd: source, signal: context.signal, timeout: 10000, group: false, captureExit: true, moduleRoot: source });
  const output = lastJson(result.stdout);
  if (result.code !== 0 || !output) {
    throw Object.assign(new Error('Canonical Foreman could not evaluate the request.'), { code: 'foreman_command_failed' });
  }
  return output;
}
