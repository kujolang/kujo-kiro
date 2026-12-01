import { delimiter, join } from 'node:path';
import { realpath } from 'node:fs/promises';
import { containedFile } from './ability.mjs';
import { boundedFile, digest, run, root } from './runtime.mjs';
import { lastJson } from './dispatch-ability.mjs';

const ids = ['kujo.mcp.repository.profile', 'kujo.mcp.manifest.validate'];

export function mcpCoreEntries(matrix) {
  return matrix.abilities.filter(row => ids.includes(row.id)).map(row => ({
    definition: row.source_variants.find(variant => variant.repository === 'mcp').definition,
    adapter: 'mcp_core', source: 'mcp', tool: { name: row.id.replaceAll('.', '_'), description: row.title },
  }));
}

export async function mcpCoreAbility(source, abilitySource, runtime, workspace, input, context) {
  if (context.definition.id === 'kujo.mcp.manifest.validate') {
    const file = containedFile(workspace, input.manifest);
    if (await realpath(file) !== file || digest(await boundedFile(file, 1048576)) !== context.controls.files.manifest) {
      throw new Error('The MCP manifest changed before validation.');
    }
  }
  const script = join(root, 'src', 'mcp-core.kujo');
  const result = await run(runtime, ['run', '--interpreter', '--isolated-imports', '--untrusted', '--allow-fs-read',
    '--allow-clock', script], { source, workspace, definition: context.definition, input, invocation: context.invocationId },
  { cwd: source, signal: context.signal, timeout: 30000, group: false, captureExit: true, moduleRoot: [source, abilitySource].join(delimiter) });
  const canonical = lastJson(result.stdout);
  if (result.code !== 0 || canonical?.ok !== true || canonical?.receipt?.status !== 'succeeded') {
    throw Object.assign(new Error('The canonical MCP core pack rejected the read.'), {
      code: 'mcp_core_failed', details: { exit_code: result.code, canonical_code: canonical?.code },
    });
  }
  return canonical.receipt.result;
}
