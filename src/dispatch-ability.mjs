import { realpath } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { containedFile } from './ability.mjs';
import { boundedFile, digest, run } from './runtime.mjs';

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
    const metadata = JSON.parse(await boundedFile(state, 4194304));
    if (metadata.run_id !== id || typeof metadata.status !== 'string') throw new Error('Dispatch state identity differs from the run.');
    structured = { run_id: id, status: metadata.status, workflow_id: metadata.workflow_id, state_path: relative(cwd, state) };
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
