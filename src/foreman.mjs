import { lstat, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { boundedFile, digest, object, root, run } from './runtime.mjs';
import { lastJson } from './dispatch-ability.mjs';

const ids = ['kujo.foreman.verification.plan', 'kujo.foreman.release.judge', 'kujo.foreman.change.analyze',
  'kujo.foreman.repair.apply-bounded', 'kujo.foreman.verification.execute'];

export function foremanEntries(matrix) {
  return matrix.abilities.filter(row => ids.includes(row.id)).map(row => ({
    definition: row.source_variants.find(variant => variant.repository === 'kujo-foreman').definition,
    adapter: 'foreman', source: 'kujo-foreman', tool: { name: row.id.replaceAll('.', '_'), description: row.title },
  }));
}

async function invokeForeman(source, runtime, input, context, capabilities = []) {
  const result = await run(runtime, ['run', '--interpreter', '--isolated-imports', '--untrusted',
    '--allow-fs-read', ...capabilities, join(root, 'src', 'foreman.kujo')], { id: context.definition.id, input },
  { cwd: source, signal: context.signal, timeout: 10000, group: false, captureExit: true, moduleRoot: source });
  const output = lastJson(result.stdout);
  if (result.code !== 0 || !output) {
    throw Object.assign(new Error('Canonical Foreman could not evaluate the request.'), { code: 'foreman_command_failed' });
  }
  return output;
}

async function git(cwd, args, signal) {
  return run('/usr/bin/git', ['--no-pager', ...args], undefined, { cwd, signal, group: false, timeout: 10000,
    environment: { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_NO_REPLACE_OBJECTS: '1' } });
}

export async function foremanTarget(paths, workspace, input, id) {
  const repository = await paths.safeExistingDirectory(workspace, input.repository);
  const file = id.endsWith('apply-bounded') ? input.proposal?.path : 'main.kujo';
  if (id.endsWith('apply-bounded') && (typeof file !== 'string' || !/^[a-zA-Z0-9_][a-zA-Z0-9_.\/-]{0,254}\.(md|txt)$/.test(file) ||
      file.split('/').some(part => !part || part.startsWith('.')))) throw new Error('Use a normal documentation file in the workspace.');
  const selected = await paths.safeExistingFile(repository, file);
  const bytes = await boundedFile(selected, 65536);
  return { file, bytes, checksum: digest(bytes) };
}

async function candidate(source, runtime, input, context) {
  const { id } = context.definition;
  const repair = id.endsWith('apply-bounded');
  if (!repair && input.check_id !== 'verify-kujo-check') {
    return { status: 'blocked', receipt: { status: 'blocked', check_id: input.check_id, reason: 'isolated_workcell_required' } };
  }
  const target = await foremanTarget(context.paths, input.repository, { ...input, repository: '.' }, id);
  if (target.checksum !== context.controls.files.foreman_input) throw new Error('Foreman input changed before launch.');
  let proposal;
  if (repair) {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(target.bytes);
    const supplied = input.proposal;
    if (!object(supplied) || supplied.kind !== 'deterministic' || supplied.rule !== 'docs-common-typo-v1' ||
        supplied.find !== 'threee' || supplied.replace !== 'three' || supplied.expected_digest !== target.checksum ||
        text.split('threee').length !== 2) {
      throw Object.assign(new Error('Use a canonical single-occurrence Foreman documentation typo proposal.'),
        { code: 'foreman_repair_scope_denied' });
    }
    proposal = { ...supplied, summary: 'Correct a documentation typo.', changed_lines: 1, changed_files: 1 };
  }
  const scratch = await mkdtemp(join(context.state, repair ? 'foreman-repair-' : 'foreman-check-'));
  let retained = false;
  try {
    const file = join(scratch, target.file);
    await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    await writeFile(file, target.bytes, { flag: 'wx', mode: 0o600 });
    if (repair) {
      const result = await invokeForeman(source, runtime, { repository: scratch, proposal }, context,
        ['--allow-fs-write', '--allow-clock']);
      if (!result.ok) return result;
      const after = await boundedFile(file, 65536);
      if (digest(after) !== result.after_digest) throw new Error('Canonical repair evidence did not match the candidate.');
      retained = true;
      return { ...result, applied_to_workspace: false, candidate_path: file, artifacts: [file] };
    }
    const receipt = await invokeForeman(source, runtime, { repository: scratch, check_id: input.check_id, runtime },
      context, ['--allow-process-exec', '--allow-clock']);
    return { status: receipt.status, receipt };
  } finally {
    if (!retained) await rm(scratch, { recursive: true, force: true });
  }
}

export async function foreman(source, runtime, input, context) {
  const { id } = context.definition;
  if (id.endsWith('apply-bounded') || id.endsWith('verification.execute')) return candidate(source, runtime, input, context);
  if (id !== 'kujo.foreman.change.analyze') return invokeForeman(source, runtime, input, context);
  const { repository } = input;
  const { paths, state, signal } = context;
  const objects = await paths.safeExistingDirectory(repository, '.git/objects');
  if (/[\r\n]/.test(objects)) throw new Error('Unsupported Git object directory.');
  const alternate = await lstat(join(objects, 'info', 'alternates')).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (alternate) throw new Error('Analyze a repository with its own Git object store.');
  const resolveCommit = async ref => {
    if (!/^[A-Za-z0-9][A-Za-z0-9/._-]{0,511}$/.test(ref)) throw new Error('Use an explicit Git ref or commit ID.');
    const oid = (await git(repository, ['rev-parse', '--verify', '--end-of-options', ref + '^{commit}'], signal)).trim();
    if (!/^[a-f0-9]{40}$/.test(oid)) throw new Error('Expected a SHA-1 Git commit ID.');
    return oid;
  };
  const [base, head] = await Promise.all([resolveCommit(input.base_ref), resolveCommit(input.head_ref)]);
  const scratch = await mkdtemp(join(state, 'foreman-git-'));
  try {
    await git(scratch, ['init', '--bare', '--template='], signal);
    // Canonical Foreman reads only an object view with no project configuration or worktree scripts.
    await writeFile(join(scratch, 'objects', 'info', 'alternates'), objects + '\n', { flag: 'wx', mode: 0o600 });
    const result = await invokeForeman(source, runtime, { repository: scratch, base_ref: base, head_ref: head }, context, ['--allow-process-exec', '--allow-clock']);
    const data = result.artifact?.data;
    return { ok: result.ok, base_commit: base, head_commit: head, changed_files: data?.file_count,
      insertions: data?.insertions, deletions: data?.deletions, diff_sha256: data?.diff_sha256,
      foreman_artifact_id: result.artifact?.artifact_id };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
