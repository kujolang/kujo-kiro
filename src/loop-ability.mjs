import { mkdir, mkdtemp, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { boundedFile, digest, run } from './runtime.mjs';
import { workcell } from './workcell.mjs';

const id = 'kujo.workflows.loop.run';
const runner = 'loop-engineering/scripts/run-workflow.sh';
const runnerDigest = '46082194ce68671356cb182c09c2abd9ecc7f1aa4539029bbd66cde189d2793e';
const wrapperDirectory = '.kujo-kiro-loop';

export function loopEntries(matrix) {
  return matrix.abilities.filter(row => row.id === id).map(row => {
    const sourceDefinition = row.source_variants.find(variant => variant.repository === 'kujo-hermes').definition;
    return { definition: { ...sourceDefinition, idempotency: { mode: 'keyed' } }, sourceDefinition,
      adapter: 'contained_loop', source: 'kujo-workflows', tool: { name: 'kujo_workflows_loop_run', description: row.title } };
  });
}

function git(cwd, args, signal) {
  return run('/usr/bin/git', ['--no-pager', '-c', 'core.hooksPath=/dev/null', ...args], undefined, {
    cwd, signal, timeout: 15000, group: false, environment: {
      GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_NO_REPLACE_OBJECTS: '1',
    },
  });
}

export function loopImageId(value) {
  if (typeof value !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(value)) {
    throw new Error('Select the immutable ID of an installed local image with Bash, Git and the project toolchain.');
  }
  return value;
}

export async function loopRevision(paths, workspace, signal) {
  await paths.safeExistingDirectory(workspace, '.git');
  const revision = (await git(workspace, ['rev-parse', '--verify', 'HEAD^{commit}'], signal)).trim();
  if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error('Use a local Git workspace with a committed SHA-1 revision.');
  return revision;
}

export async function containedLoop(source, workcellSource, runtime, workspace, state, input, context, dockerSocket, image) {
  const revision = await loopRevision(context.paths, workspace, context.signal);
  if (revision !== context.controls.files.loop_revision) throw new Error('Loop source revision changed before launch.');
  const selected = await context.paths.safeExistingFile(workspace, input.config);
  const config = await boundedFile(selected, 65536);
  if (digest(config) !== context.controls.files.config) throw new Error('Loop configuration changed before launch.');
  const script = join(source, runner);
  const runnerBytes = await boundedFile(script, 65536);
  if (await realpath(script) !== script || digest(runnerBytes) !== runnerDigest) {
    throw new Error('Install the reviewed Loop Engineering runner at 981edc295dffa657d1f483c534e516e48fe9a872.');
  }
  const entries = (await git(workspace, ['ls-tree', '-rz', '-l', revision], context.signal)).split('\0').filter(Boolean);
  const sizes = entries.map(entry => /^\d{6} \w+ [a-f0-9]{40} +([0-9]+|-)\t/.exec(entry)?.[1]);
  if (entries.length > 4096 || sizes.includes(undefined) ||
      sizes.reduce((total, size) => total + (size === '-' ? 0 : Number(size)), 0) > 62914560) {
    throw new Error('The committed Loop snapshot exceeds the file or byte limit.');
  }
  const runState = await mkdtemp(join(state, 'loop-'));
  const snapshot = join(runState, 'snapshot');
  const archive = join(runState, 'source.tar');
  await mkdir(snapshot, { mode: 0o700 });
  try {
    await git(workspace, ['archive', '--format=tar', '--output=' + archive, revision], context.signal);
    if ((await stat(archive)).size > 67108864) throw new Error('The Loop source snapshot exceeds 64 MiB.');
    await run('/usr/bin/tar', ['-xf', archive, '-C', snapshot], undefined,
      { cwd: runState, timeout: 15000, signal: context.signal, group: false });
  } finally {
    await rm(archive, { force: true });
  }
  const wrapper = join(snapshot, wrapperDirectory);
  await mkdir(wrapper, { mode: 0o700 });
  await writeFile(join(wrapper, 'run-workflow.sh'), runnerBytes, { flag: 'wx', mode: 0o600 });
  await writeFile(join(wrapper, 'loop.yml'), config, { flag: 'wx', mode: 0o600 });
  const guardedRunner = [
    'bash .kujo-kiro-loop/run-workflow.sh --config .kujo-kiro-loop/loop.yml',
    'test "$(awk \'/^## Verdict$/ { getline; getline; print; exit }\' .kujo-kiro-loop/SUMMARY.md)" = success',
  ].join(' && ');
  const definition = JSON.stringify({
    version: 1, name: 'kiro-loop-engineering', command: ['bash', '-c', guardedRunner],
    workspace: { strategy: 'git-worktree', mount_path: '/workspace' },
    runtime: { backend: 'docker', image, build_context: '' },
    filesystem: { read_only_root: true, tmpfs: ['/tmp'] }, network: { mode: 'none' },
    secrets: [], environment: { allow: [], set: {} },
    resources: { cpus: 2, memory: '1g', pids: 128, timeout_ms: 120000 },
    artifacts: { export: [wrapperDirectory + '/SUMMARY.md', wrapperDirectory + '/ledger.tsv', wrapperDirectory + '/blockers.md'] },
    receipt: { path: '.workcell/runs' }, cleanup: { keep_failed: false },
  });
  const file = wrapperDirectory + '/workcell.json';
  await writeFile(join(snapshot, file), definition, { flag: 'wx', mode: 0o600 });
  await git(snapshot, ['init', '--template='], context.signal);
  await git(snapshot, ['add', '--all', '--force'], context.signal);
  await git(snapshot, ['-c', 'user.name=Kujo Workcell', '-c', 'user.email=workcell@example.invalid',
    'commit', '--no-gpg-sign', '-qm', 'Reviewed Loop snapshot'], context.signal);
  const workcellTemp = join(runState, 'engine-tmp');
  await mkdir(workcellTemp, { mode: 0o700 });
  const result = await workcell(workcellSource, runtime, snapshot, runState, { file }, {
    ...context, workcellTemp, definition: { id: 'kujo.workcell.definition.run' }, controls: { files: { file: digest(definition) } },
  }, dockerSocket);
  return { ...result, source_revision: revision, artifacts: [result.structured?.output_dir].filter(Boolean) };
}
