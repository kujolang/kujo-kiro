import { realpath } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { loadAdapter } from './ability.mjs';
import { boundedFile, digest } from './runtime.mjs';

// Pin the complete import closure of the upstream read-side adapters.
export const openCodeRevision = 'd3d6b2ccb69d53e90ca6b3821c2fc46e171b0370';
const files = {
  'lib/source-tools.mjs': 'd3152d6a8dcaa3c02ebfaaaf039f71c6262b025b119110fe4bc329177ca0125c',
  'lib/source-execution.mjs': 'fbe7524c520c9064fe65ce771805171cb7a957ff64de8cf996cc54f32b07f601',
  'lib/paths.mjs': '5de8f8282d04459e6fda1207fbf38079c7fdbb3ffff3e8702f16ce18b5842c6b',
  'lib/process.mjs': 'a629489e3e36b63ea98dd5c9808b5f7a6862ec42818c585931b43fffab0f6a56',
  'lib/starters.mjs': 'fbcc829d2d02310712c77925d33bd402fcdc0c2df372d189dd5d02b0fca7394e',
  'catalog/starter-components.json': '98bf55d36c9bdc362a39039afda6a71d74a04f28f24dcca6e2b4beadc6407491',
  'lib/io.mjs': 'eb2669cfb6288ff527aaf684f9e7d80e0f0a2793a2d01461ba620033164a6647',
};
const ids = [
  'kujo.opencode.source.inspect', 'kujo.opencode.source.format', 'kujo.opencode.source.preview',
  'kujo.opencode.starter.preview', 'kujo.opencode.starter.create', 'kujo.opencode.starter.inspect',
];

export function openCodeEntries(matrix) {
  return matrix.abilities.filter(row => ids.includes(row.id)).map(row => ({
    definition: row.source_variants.find(variant => variant.repository === 'kujo-opencode').definition,
    adapter: 'opencode_review', source: 'kujo-opencode', tool: { name: row.id.replaceAll('.', '_'), description: row.title },
  }));
}

export async function openCodeAvailable(source) {
  try {
    for (const [name, checksum] of Object.entries(files)) {
      const path = join(source, name);
      if (await realpath(path) !== path || digest(await boundedFile(path, 262144)) !== checksum) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function sourceReview(source, binary, project, input, context) {
  const { signal } = context;
  if (context.definition.id === 'kujo.opencode.source.preview') {
    const { previewExecution } = await loadAdapter(source, 'lib/source-execution.mjs');
    const result = await previewExecution({ project, binary, input, signal });
    return {
      mode: result.execution_input.mode, runtime_sha256: result.execution_input.runtime_sha256,
      total_bytes: result.total_bytes, files: result.files.map(({ path, sha256, size }) => ({ path, sha256, size })),
      executed_program: false,
    };
  }
  const { inspectSource } = await loadAdapter(source, 'lib/source-tools.mjs');
  const mode = context.definition.id === 'kujo.opencode.source.format' ? 'format' : 'inspect';
  const result = await inspectSource({ project, binary, file: input.file, mode, signal });
  const observed = { file: result.file, sha256: result.sha256, source_bytes: result.source_bytes,
    executed_program: result.executed_program, modified_source: result.modified_source };
  if (mode === 'format') {
    const formatted = result.format.diagnostics.formatted_source;
    return { ...observed, formatting_changed: formatted !== result.original, formatted_sha256: digest(formatted) };
  }
  return { ...observed, valid: result.valid, check_exit_code: result.check.exit_code, lint_exit_code: result.lint.exit_code };
}

export async function starter(source, sourceRoot, binary, project, input, context) {
  const { previewStarter, createStarter, inspectStarter } = await loadAdapter(source, 'lib/starters.mjs');
  const catalog = JSON.parse(await boundedFile(join(source, 'catalog/starter-components.json'), 262144));
  const sources = {};
  for (const component of catalog.components) {
    const path = join(sourceRoot, component.id);
    if (await realpath(path).catch(() => null) === path) {
      // The canonical generator checks each copied file against this inventory.
      sources[component.id] = { path, commit: component.gitCommit };
    }
  }
  const options = { binary, project, input, sources, signal: context.signal };
  switch (context.definition.id) {
    case 'kujo.opencode.starter.preview': {
      const result = await previewStarter(options);
      return { ...result, destination: relative(project, result.destination) };
    }
    case 'kujo.opencode.starter.inspect': {
      const { digest, status, files, directories } = await inspectStarter(options);
      return { digest, status, files, directories };
    }
    case 'kujo.opencode.starter.create': {
      const { digest, kind, entrypoint, files } = await createStarter(options);
      return { digest, kind, entrypoint: relative(project, entrypoint), files };
    }
  }
}
