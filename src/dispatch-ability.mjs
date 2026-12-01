import { mkdtemp, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { containedFile } from './ability.mjs';
import { boundedFile, digest, object, run } from './runtime.mjs';

const controlCommands = {
  'kujo.dispatch.runs.list': 'runs',
  'kujo.dispatch.run.inspect': 'inspect',
  'kujo.dispatch.checkpoint.decide': 'resume-decision',
};
const identifier = /^[A-Za-z0-9][A-Za-z0-9_-]{0,255}$/;

export function dispatchEntries(matrix) {
  return matrix.abilities.filter(row => Object.hasOwn(controlCommands, row.id)).map(row => ({
    definition: row.source_variants.find(variant => variant.repository === 'kujo-opencode').definition,
    adapter: 'dispatch_control', source: 'dispatch',
    tool: { name: row.id.replaceAll('.', '_'), description: row.title },
  }));
}

export async function dispatchRunState(paths, cwd, input) {
  if (typeof input.run_id !== 'string' || !identifier.test(input.run_id)) throw new Error('Invalid Dispatch run identity.');
  const output = await paths.safeExistingDirectory(cwd, input.output_dir || '.kujo/dispatch');
  const state = await paths.safeExistingFile(output, join(input.run_id, 'state.json'));
  return { state, bytes: await boundedFile(state, 4194304) };
}

async function optionalFile(paths, dir, name) {
  try { return await paths.safeExistingFile(dir, name); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

function checkpoint(control) {
  if (control?.schema !== 'kujo.control-view/v1' || !control.available) return undefined;
  const event = control.human_intervention;
  const matched = {
    run_id: control.run_id, step_id: event?.run?.step_id, event_id: event?.event_id,
    decision_id: event?.security?.decision_id,
  };
  if (event?.run?.run_id !== control.run_id || !Object.values(matched).every(id => typeof id === 'string' && identifier.test(id)) ||
      !Number.isSafeInteger(control.state_revision) || control.state_revision < 1 || !['paused', 'needs_changes'].includes(control.run_status)) return undefined;
  return { ...matched, expected_revision: control.state_revision,
    allowed_actions: ['approve', 'reject', 'request_changes'].filter(action => event?.allowed_actions?.includes(action)) };
}

export async function dispatchControl(source, runtime, cwd, state, input, context) {
  const command = controlCommands[context.definition.id];
  const paths = context.paths;
  const args = ['run', '--interpreter', '--isolated-imports', join(source, 'dispatch.kujo'), '--'];
  const output = await paths.safeExistingDirectory(cwd, input.output_dir || '.kujo/dispatch');
  const outputArgs = ['--output-root', relative(cwd, output) || '.'];
  const invoke = async (extra, timeout = 10000) => {
    const result = await run(runtime, [...args, ...extra], undefined, { cwd, signal: context.signal, timeout,
      group: false, captureExit: true, environment: process.env });
    if (result.code !== 0) throw Object.assign(new Error('Canonical Dispatch returned an error.'), {
      code: 'dispatch_command_failed', details: { exit_code: result.code, structured: lastJson(result.stdout) },
    });
    return lastJson(result.stdout);
  };
  for (const name of ['state.db', 'state.db-wal', 'state.db-shm', 'state.db-journal']) {
    const sqlite = await optionalFile(paths, output, join('.dispatch', name));
    if (sqlite && command === 'resume-decision') {
      throw new Error('Use canonical Dispatch to decide checkpoints backed by a database.');
    }
  }

  if (command === 'runs') {
    const entries = await readdir(output, { withFileTypes: true });
    if (entries.length > 10000) throw new Error('Dispatch output exceeds the discovery limit.');
    const index = await optionalFile(paths, output, '.dispatch-run-index.json');
    const keys = new Set(entries.filter(entry => entry.name.startsWith('run-')).map(entry => entry.name));
    if (index) {
      const bytes = await boundedFile(index, 2097152);
      let parsed;
      try { parsed = JSON.parse(bytes); } catch { /* Canonical Dispatch handles index repair. */ }
      if (object(parsed?.runs)) for (const name of Object.keys(parsed.runs)) keys.add(name);
    }
    for (const name of keys) {
      if (!identifier.test(name)) throw new Error('Dispatch index contains an invalid run identity.');
      await optionalFile(paths, output, join(name, 'state.json'));
    }
    const result = await invoke(['runs', ...outputArgs, '--limit', String(input.limit ?? 50), '--offset', String(input.offset ?? 0), '--json']);
    if (!Array.isArray(result?.runs)) throw new Error('Dispatch returned an invalid run list.');
    const runs = result.runs.filter(row => typeof row?.run_id === 'string' && identifier.test(row.run_id))
      .map(row => ({ run_id: row.run_id, status: typeof row.status === 'string' && /^[a-z_]{1,32}$/.test(row.status) ? row.status : 'unknown' }));
    return { exit_code: 0, structured: { runs, total: result.total } };
  }
  const observed = await dispatchRunState(paths, cwd, input);
  if (command === 'resume-decision' && digest(observed.bytes) !== context.controls.files.dispatch_state) {
    throw Object.assign(new Error('The Dispatch run changed after approval.'), { code: 'dispatch_checkpoint_changed' });
  }
  const inspected = await invoke(['inspect', input.run_id, ...outputArgs, '--json']);
  if (inspected?.ok !== true || inspected.run_id !== input.run_id) throw new Error('Dispatch returned an invalid run inspection.');
  const current = checkpoint(inspected.control);
  if (command === 'inspect') {
    return { exit_code: 0, structured: { run_id: input.run_id, status: inspected.control?.run_status, checkpoint: current } };
  }
  const recorded = await boundedFile(join(state, 'receipts.jsonl'), 9 * 1024 * 1024);
  const observedHash = digest(observed.bytes);
  const known = recorded.toString().trim().split('\n').reverse().some(line => {
    if (!line) return false;
    const receipt = JSON.parse(line);
    const result = receipt.result?.structured;
    return receipt.status === 'succeeded' &&
      ['kujo.dispatch.workflow.run', 'kujo.dispatch.checkpoint.decide'].includes(receipt.ability_id) &&
      result?.state_file === observed.state && result?.state_sha256 === observedHash;
  });
  if (!known) {
    throw Object.assign(new Error('This checkpoint does not match a private Kujo Kiro receipt. Use canonical Dispatch for recovery.'), {
      code: 'dispatch_checkpoint_provenance',
    });
  }
  const fields = ['run_id', 'step_id', 'event_id', 'decision_id', 'expected_revision'];
  if (!current || fields.some(key => input[key] !== current[key]) || !current.allowed_actions.includes(input.decision)) {
    throw Object.assign(new Error('Inspect the current Dispatch checkpoint before making a decision.'), { code: 'dispatch_checkpoint_changed' });
  }
  const directory = await mkdtemp(join(state, 'dispatch-decision-'));
  try {
    const file = join(directory, 'decision.json');
    await writeFile(file, JSON.stringify({
      run_id: input.run_id, step_id: input.step_id, event_id: input.event_id, decision_id: input.decision_id,
      expected_state_revision: input.expected_revision, decision: input.decision, response: input.response,
    }), { flag: 'wx', mode: 0o600 });
    const currentState = await dispatchRunState(paths, cwd, input);
    if (digest(currentState.bytes) !== observedHash) {
      throw Object.assign(new Error('The Dispatch run changed before launch.'), { code: 'dispatch_checkpoint_changed' });
    }
    await invoke(['resume-decision', file, ...outputArgs, '--non-interactive'], 230000);
    const after = await invoke(['inspect', input.run_id, ...outputArgs, '--json']);
    if (after?.ok !== true || after.run_id !== input.run_id) throw new Error('Dispatch returned an invalid run inspection.');
    const finalState = await dispatchRunState(paths, cwd, input);
    return { exit_code: 0, structured: { run_id: input.run_id, status: after.control?.run_status,
      checkpoint: checkpoint(after.control), state_file: finalState.state, state_sha256: digest(finalState.bytes) } };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function dispatchAbility(source, runtime, cwd, input, context) {
  const workflow = containedFile(cwd, input.workflow_file);
  if (await realpath(workflow) !== workflow ||
      digest(await boundedFile(workflow, 4194304)) !== context.controls.files.workflow_file) {
    throw new Error('Dispatch workflow changed before launch.');
  }
  const running = context.definition.id.endsWith('.run');
  const args = ['run', '--interpreter', '--isolated-imports', join(source, 'dispatch.kujo'), '--'];
  let output;
  if (running) {
    const data = JSON.parse(input.input_json || '{}');
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Dispatch input must be an object.');
    output = containedFile(cwd, input.output_dir || '.kujo/dispatch');
    const { safeOutputPath } = context.paths;
    await safeOutputPath(cwd, output);
    args.push('run', input.topic, '--workflow-file', relative(cwd, workflow), '--input-json',
      JSON.stringify(data), '--output-root', relative(cwd, output), '--non-interactive');
  } else {
    args.push('validate', '--workflow-file', relative(cwd, workflow), '--json');
  }
  const result = await run(runtime, args, undefined, { cwd, signal: context.signal,
    timeout: running ? 230000 : 10000, group: false, captureExit: true, environment: process.env });
  let structured = lastJson(result.stdout);
  if (running && result.code === 0) {
    const id = /^Run ID: (run-[A-Za-z0-9_-]{1,112})$/m.exec(result.stdout)?.[1];
    if (!id) throw new Error('Dispatch completed without a recognizable run identity.');
    const state = join(output, id, 'state.json');
    if (await realpath(state) !== state) throw new Error('Dispatch state is outside its expected evidence path.');
    const bytes = await boundedFile(state, 4194304);
    const metadata = JSON.parse(bytes);
    if (metadata.run_id !== id || typeof metadata.status !== 'string') throw new Error('Dispatch state identity differs from the run.');
    structured = { run_id: id, status: metadata.status, workflow_id: metadata.workflow_id, state_path: relative(cwd, state),
      state_file: state, state_sha256: digest(bytes) };
  }
  if (result.code !== 0) throw Object.assign(new Error('Canonical Dispatch returned an error.'),
    { code: 'dispatch_command_failed', details: structured ? { exit_code: result.code, structured } : { exit_code: result.code } });
  return { exit_code: result.code, ...(structured ? { structured } : {}) };
}

export function lastJson(stdout) {
  try { return JSON.parse(stdout); } catch {}
  for (const line of stdout.trim().split('\n').reverse()) {
    try { return JSON.parse(line); } catch {}
  }
  return undefined;
}
