import { join } from 'node:path';
import { boundedFile, digest, run } from './runtime.mjs';

const id = 'kujo.opencode.runledger.correlate';
const identifier = /^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/;

export function runledgerEntries(matrix) {
  return matrix.abilities.filter(row => row.id === id).map(row => ({
    definition: row.source_variants.find(variant => variant.repository === 'kujo-opencode').definition,
    adapter: 'runledger_correlate', source: 'runledger',
    tool: { name: 'kujo_runledger_correlate', description: row.title },
  }));
}

export async function runledgerTarget(paths, cwd, input) {
  const { run_id: runId, watchdog_trace_id: watchdog, eval_run_id: evaluation } = input;
  if (!identifier.test(runId) || watchdog === undefined && evaluation === undefined ||
      watchdog !== undefined && !/^[a-f0-9]{32}$/.test(watchdog) || evaluation !== undefined && !identifier.test(evaluation)) {
    throw new Error('Supply a valid RunLedger ID and a Watchdog trace or Eval run ID.');
  }
  const ledger = await paths.safeExistingDirectory(cwd, input.ledger_dir || '.runledger');
  const record = await paths.safeExistingFile(ledger, join('runs', runId + '.json'));
  return { ledger, checksum: digest(await boundedFile(record, 1048576)) };
}

export async function correlateRunledger(source, runtime, cwd, input, context) {
  const { ledger, checksum } = await runledgerTarget(context.paths, cwd, input);
  if (checksum !== context.controls.files.runledger_record) {
    throw Object.assign(new Error('The RunLedger record changed before launch.'), { code: 'runledger_record_changed' });
  }
  const args = ['run', '--interpreter', '--isolated-imports', join(source, 'runledger.kujo'), '--',
    'correlate', input.run_id, '--ledger', ledger];
  if (input.watchdog_trace_id !== undefined) args.push('--watchdog-trace', input.watchdog_trace_id);
  if (input.eval_run_id !== undefined) args.push('--eval-run', input.eval_run_id);
  const result = await run(runtime, args, undefined, { cwd, signal: context.signal, timeout: 10000,
    group: false, captureExit: true, environment: process.env });
  if (result.code !== 0) {
    throw Object.assign(new Error('Canonical RunLedger could not update the evidence links.'), { code: 'runledger_correlate_failed' });
  }
  return { exit_code: result.code, run_id: input.run_id };
}
