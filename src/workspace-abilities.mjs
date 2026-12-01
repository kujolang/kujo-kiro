import { lstat, mkdir } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { loadAdapter } from './ability.mjs';
import { boundedFile, digest, run } from './runtime.mjs';

const bindings = {
  'kujo.opencode.knowledge.preview': ['rag', 'previewKnowledge'],
  'kujo.opencode.knowledge.index': ['rag', 'indexKnowledge'],
  'kujo.opencode.knowledge.status': ['rag', 'knowledgeStatus'],
  'kujo.opencode.knowledge.query': ['rag', 'queryKnowledge'],
  'kujo.opencode.knowledge.recover': ['rag', 'recoverKnowledge'],
  'kujo.opencode.mcp.preview': ['mcp', 'mcpWorkflow'],
  'kujo.opencode.mcp.generate': ['mcp', 'mcpWorkflow'],
  'kujo.hermes.mcp.make.execute': ['mcp', 'mcpProfile'],
  'kujo.opencode.agents.smoke': ['agents-sdk', 'agentsSmoke'],
};

export function workspaceEntries(matrix) {
  return matrix.abilities.filter(row => Object.hasOwn(bindings, row.id)).map(row => {
    const hermes = row.id.startsWith('kujo.hermes.');
    const upstream = row.source_variants.find(variant => variant.repository === (hermes ? 'kujo-hermes' : 'kujo-opencode')).definition;
    const definition = hermes ? { ...upstream, output_schema: { type: 'object', additionalProperties: true } } : upstream;
    return { definition, ...(hermes ? { sourceDefinition: upstream } : {}),
      adapter: 'workspace_tools', source: bindings[row.id][0], tool: { name: row.id.replaceAll('.', '_'), description: row.title } };
  });
}

export async function knowledgeJournal(paths, project, name = 'default') {
  if (!/^[a-z][a-z0-9_-]{0,63}$/.test(name)) throw new Error('Invalid knowledge collection name.');
  const lock = await paths.safeOutputPath(project, '.kujo/knowledge/' + name + '.install-lock');
  const info = await lstat(lock).catch(error => { if (error.code !== 'ENOENT') throw error; });
  if (!info) return null;
  const selected = await paths.safeExistingFile(project, info.isDirectory() ? join(lock, 'owner.json') : lock);
  return digest(await boundedFile(selected, 32768));
}

async function mcpProfile(source, runtime, project, input, paths, signal) {
  const output = await paths.safeOutputPath(project, input.output_dir || '.mcp');
  await paths.safeExistingDirectory(project, dirname(output));
  await mkdir(output, { mode: 0o700 }).catch(error => {
    if (error.code !== 'EEXIST') throw error;
    throw Object.assign(new Error('Choose a new MCP output directory.'), { code: 'kujo_output_exists' });
  });
  const result = await run(runtime, ['run', '--interpreter', '--isolated-imports', join(source, 'mcp.kujo'),
    '--', 'make', project, '--out', output, '--artifacts', join(output, 'artifacts'), '--profile-only', '--no-ai'],
  undefined, { cwd: source, moduleRoot: source, signal, group: false, timeout: 30000, captureExit: true });
  if (result.code !== 0) throw Object.assign(new Error('Canonical MCP profiling failed.'), { code: 'kujo_build_failed' });
  return { exit_code: 0, output_dir: relative(project, output) };
}

export async function workspaceAbility({ adapter, source, runtime, project, input, context, paths }) {
  const id = context.definition.id;
  const [dependency, operation] = bindings[id];
  const { signal } = context;
  if (dependency === 'rag') {
    if (operation === 'recoverKnowledge') {
      const journal = await knowledgeJournal(paths, project, input.name);
      if (journal !== (context.controls.files.knowledge_journal ?? null)) {
        throw Object.assign(new Error('The recovery journal changed before execution.'), { code: 'kujo_knowledge_changed' });
      }
      if (!journal) return { recovered: false };
    }
    const knowledge = await loadAdapter(adapter, 'lib/knowledge.mjs');
    return knowledge[operation]({ project, config: { sources: { rag: { path: source } }, kujo_bin: runtime }, input, signal });
  }
  if (operation === 'mcpProfile') return mcpProfile(source, runtime, project, input, paths, signal);
  const build = await loadAdapter(adapter, 'lib/build-workflows.mjs');
  if (operation === 'agentsSmoke') return build.agentsSmoke({ binary: runtime, source, signal });
  const result = await build.mcpWorkflow({
    project, binary: runtime, source, input, signal, preview: id.endsWith('.preview'),
  });
  return { ...result,
    ...(result.output_dir ? { output_dir: relative(project, result.output_dir) } : {}),
    ...(result.artifacts ? { output_dir: relative(project, result.artifacts[0]) } : {}),
  };
}

export function workspaceResult(id, result) {
  if (id.startsWith('kujo.opencode.knowledge.')) {
    const { state, name, digest, index_input, files, recovered, citation_root } = result;
    return { state, name, digest, index_input, files, recovered, citation_root };
  }
  if (id === 'kujo.opencode.agents.smoke') {
    return { examples: Object.entries(result.examples).map(([name, example]) =>
      ({ name, passed: example.ok === true, requires_network: example.requires_network === true })) };
  }
  return { exit_code: result.exit_code ?? result.exitCode, output_dir: result.output_dir,
    generated_tools: result.generated_tools };
}
