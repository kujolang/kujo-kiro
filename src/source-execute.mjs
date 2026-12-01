import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { loadAdapter } from './ability.mjs';
import { boundedFile, digest, run } from './runtime.mjs';

export async function executeReviewedSource(adapter, binary, project, state, input, context) {
  if (input.mode !== 'run') {
    throw Object.assign(new Error('Run test snapshots inside Workcell with a reviewed test environment.'),
      { code: 'kiro_source_test_requires_workcell' });
  }
  const { previewExecution } = await loadAdapter(adapter, 'lib/source-execution.mjs');
  const { safeExistingFile } = await loadAdapter(adapter, 'lib/paths.mjs');
  const preview = await previewExecution({ project, binary, signal: context.signal,
    input: { ...input, files: input.files.map(file => file.path) } });
  const expected = preview.execution_input;
  if (expected.runtime_sha256 !== input.runtime_sha256 ||
      expected.files.some((file, index) => file.sha256 !== input.files[index].sha256)) {
    throw Object.assign(new Error('Runtime or source bytes changed after review.'), { code: 'kujo_source_changed' });
  }
  const directory = await mkdtemp(join(state, 'reviewed-source-'));
  try {
    for (const file of expected.files) {
      const source = await safeExistingFile(project, file.path);
      const bytes = await boundedFile(source, 4194304);
      if (digest(bytes) !== file.sha256) throw new Error('Reviewed source bytes changed before launch.');
      const target = join(directory, file.path);
      await mkdir(dirname(target), { recursive: true, mode: 0o700 });
      await writeFile(target, bytes, { flag: 'wx', mode: 0o600 });
    }
    const executable = join(directory, '.kujo-reviewed-runtime');
    const runtimeBytes = await boundedFile(binary, 134217728);
    if (digest(runtimeBytes) !== expected.runtime_sha256) throw new Error('Reviewed runtime changed before launch.');
    await writeFile(executable, runtimeBytes, { flag: 'wx', mode: 0o700 });
    const result = await run(executable, ['run', '--interpreter', '--isolated-imports', '--untrusted',
      './' + expected.entry, '--', ...expected.args], undefined, { cwd: directory, moduleRoot: directory,
      signal: context.signal, group: false, timeout: 10000, captureExit: true });
    if (result.code !== 0) throw Object.assign(new Error('Restricted Kujo source execution failed.'),
      { code: 'kujo_source_execution_failed', details: { exit_code: result.code } });
    return { exit_code: result.code, passed: true, sandbox: 'kujo-untrusted', files: expected.files,
      stdout_sha256: digest(result.stdout) };
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}
