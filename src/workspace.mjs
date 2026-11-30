import { executeAbility } from './ability.mjs';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  absoluteFile, boundedFile, checkEval, checkRuntime, digest, evalRevision, failure,
  hex, identity, object, privateDirectory, root, runtimeVersion, slug, validatePolicy, version, worker,
} from './runtime.mjs';

const receiptPattern = /^\d{13}-[a-f0-9-]{36}$/;
const receiptLimit = 256;

export async function binding(file) {
  absoluteFile(file);
  const config = JSON.parse(await boundedFile(file, 65536, true));
  if (!object(config) || config.schema !== 'kujo.kiro.binding/v1') throw new Error('Invalid workspace binding.');
  absoluteFile(config.runtime);
  absoluteFile(config.state);
  await privateDirectory(config.state);
  const actual = await identity(absoluteFile(config.workspace?.path));
  if (JSON.stringify(actual) !== JSON.stringify(config.workspace)) throw new Error('Workspace identity changed. Rebind from the terminal.');
  if (config.eval) absoluteFile(config.eval);
  config.bindings = validatePolicy(config.bindings);
  return config;
}

async function readReceipt(directory, id) {
  if (typeof id !== 'string' || !receiptPattern.test(id)) throw new Error('Invalid evidence ID.');
  const stored = JSON.parse(await boundedFile(join(directory, id + '.json'), 131072, true));
  if (!object(stored.record) || stored.record.id !== id || stored.sha256 !== digest(JSON.stringify(stored.record))) {
    throw new Error('Evidence digest mismatch.');
  }
  return stored;
}

async function receiptNames(directory) {
  return (await readdir(directory)).filter(name => name.endsWith('.json') && receiptPattern.test(name.slice(0, -5)))
    .sort().reverse().slice(0, receiptLimit + 1);
}

async function specReceipts(directory, spec, workspace) {
  const latest = new Map();
  for (const name of await receiptNames(directory)) {
    const { record } = await readReceipt(directory, name.slice(0, -5));
    if (record.spec !== spec || record.workspace_id !== workspace) continue;
    for (const requirement of record.requirements) {
      if (!latest.has(requirement.id)) latest.set(requirement.id, { ...requirement, receipt_id: record.id });
    }
  }
  return latest;
}

function classify(row, available) {
  const fresh = available?.fingerprint === row.fingerprint;
  const relevant = fresh ? available.results : {};
  const criteria = row.criteria.map(({ text, ...item }) => ({ ...item, outcome: relevant[item.id] || 'pending' }));
  let status = row.implementation;
  if (available && !fresh) status = 'verification_stale';
  if (fresh) {
    if (criteria.some(item => item.outcome === 'failed')) status = 'verification_failed';
    else if (criteria.some(item => item.outcome === 'blocked')) status = 'blocked';
    else if (criteria.length > 0 && criteria.every(item => item.outcome === 'passed') && !row.ambiguous_criteria) status = 'verified';
    else if (criteria.some(item => ['human_review', 'independent_review'].includes(item.verification))) status = 'awaiting_approval';
    else if (criteria.some(item => item.outcome === 'passed')) status = 'partially_verified';
  } else if (!available && criteria.some(item => ['human_review', 'independent_review'].includes(item.verification))) {
    status = 'awaiting_approval';
  }
  const { body, heading, ...published } = row;
  const design = row.design.map(({ line }) => ({ line }));
  return { ...published, design, criteria, status, receipt_id: available?.receipt_id || null };
}

export function service(bindingPath) {
  let checked;
  return async (operation, input, signal) => {
    const config = await binding(bindingPath);
    if (config.enabled !== true) return failure('binding_disabled', 'Install or re-enable workspace registration from the terminal.');
    const workspaceId = digest(JSON.stringify(config.workspace));
    const runtime = { cwd: config.workspace.path, signal };
    await (checked ??= checkRuntime(config.runtime).catch(error => { checked = undefined; throw error; }));
    const directory = join(config.state, 'evidence');
    await privateDirectory(directory);
    if (operation.startsWith('ability-')) {
      return executeAbility(config, operation.slice('ability-'.length), input, signal);
    }
    if (operation === 'doctor') {
      if (config.eval) await checkEval(config.eval);
      return { ok: true, version, runtime: runtimeVersion, workspace_bound: true,
        eval: config.eval ? evalRevision : null, verification_specs: Object.keys(config.bindings).length, ability_profile: config.ability?.profile || null };
    }
    if (operation === 'discover' || operation === 'inspect') {
      return worker(config.runtime, 'catalog.kujo', { operation, input, root }, { signal });
    }
    if (operation === 'evidence') {
      const output = await readReceipt(directory, input.id);
      if (output.record.workspace_id !== workspaceId) {
        return failure('unknown_evidence', 'Evidence is bound to another workspace.');
      }
      return output;
    }
    if (typeof input.spec !== 'string' || !slug.test(input.spec)) return failure('invalid_spec', 'Supply a spec folder name.');
    const request = { input, evaluator: [version, runtimeVersion, evalRevision], bindings: Object.hasOwn(config.bindings, input.spec) ? config.bindings[input.spec] : {} };
    const translate = () => worker(config.runtime, 'spec.kujo', request, runtime);
    const spec = await translate();
    if (!spec.ok) return spec;
    if (operation === 'factory-draft') {
      if (!spec.kujo_spec) return failure('manual_translation_required', 'Review unnumbered or ambiguous criteria before drafting a mission.');
      return worker(config.runtime, 'factory-draft.kujo', { contract: spec.kujo_spec, pack: input.pack || '' }, runtime);
    }
    if (operation === 'export-spec') {
      return spec.kujo_spec || failure('manual_translation_required', 'Spec export requires unambiguous numbered criteria for each requirement.');
    }
    if (operation === 'contract') return { ok: true, spec: spec.spec, eval: spec.eval, unknown_bindings: spec.unknown_bindings, stale_bindings: spec.stale_bindings };
    const latest = await specReceipts(directory, spec.spec, workspaceId);
    if (operation === 'status') {
      return { ok: true, spec: spec.spec, sources: spec.sources, source_fingerprint: spec.source_fingerprint,
        unknown_bindings: spec.unknown_bindings, stale_bindings: spec.stale_bindings,
        requirements: spec.requirements.filter(row => !input.requirement || row.id === input.requirement)
          .map(row => classify(row, latest.get(row.id))) };
    }
    if (operation !== 'verify') throw new Error('Unsupported operation.');
    if (!config.eval) return failure('eval_missing', 'Configure the pinned canonical Eval sources in operator setup.');
    const selected = new Set(spec.requirements.filter(row => !input.requirement || row.id === input.requirement).map(row => row.id));
    const checks = spec.eval.tests.filter(row => selected.has(row.name.split('.')[0]) &&
      (input.requirement || latest.get(row.name.split('.')[0])?.fingerprint !==
        spec.requirements.find(item => item.id === row.name.split('.')[0]).fingerprint));
    if (!checks.length) return failure('no_checks', 'No pending deterministic checks matched. Specify a requirement to rerun it.');
    const lock = join(config.state, 'verify.lock');
    try { await mkdir(lock, { mode: 0o700 }); }
    catch (error) {
      if (error.code === 'EEXIST') return failure('verification_busy', 'Another verification owns this workspace lock.');
      throw error;
    }
    try {
      if ((await receiptNames(directory)).length >= receiptLimit) {
        return failure('evidence_limit', 'Archive existing receipts outside the active evidence directory before retrying.');
      }
      await checkEval(config.eval);
      const results = await worker(config.runtime, 'evaluate.kujo', checks, { ...runtime, moduleRoot: config.eval });
      const current = await translate();
      if (signal?.aborted) return failure('cancelled', 'Verification was cancelled before evidence publication.');
      if (!current.ok || current.source_fingerprint !== spec.source_fingerprint ||
          JSON.stringify(current.observed) !== JSON.stringify(spec.observed) ||
          checks.some(check => !results[check.name] || results[check.name].observed !== spec.observed[check.params.path])) {
        return failure('inputs_changed', 'Inputs or observed digests changed during verification. Retry against stable files.');
      }
      if (JSON.stringify(await binding(bindingPath)) !== JSON.stringify(config)) {
        return failure('binding_changed', 'Workspace binding changed during verification. Review updated settings before retrying.');
      }
      const requirements = spec.requirements.flatMap(row => {
        const outcomes = Object.fromEntries(row.criteria.filter(item => Object.hasOwn(results, item.id))
          .map(item => [item.id, results[item.id].outcome]));
        return Object.keys(outcomes).length ? [{ id: row.id, fingerprint: row.fingerprint, results: outcomes }] : [];
      });
      const id = `${Date.now()}-${randomUUID()}`;
      const record = { schema: 'kujo.kiro.evidence/v1', id, workspace_id: workspaceId, spec: spec.spec,
        source_fingerprint: spec.source_fingerprint, kujo_runtime: runtimeVersion, eval_revision: evalRevision,
        integration_version: version, evidence_origin: 'kujo_managed',
        checks: checks.map(check => ({ id: check.name, kind: check.check, observed_sha256: results[check.name].observed || null })),
        requirements };
      const evidence = { record, sha256: digest(JSON.stringify(record)) };
      const staging = join(lock, id + '.json');
      await writeFile(staging, JSON.stringify(evidence) + '\n', { mode: 0o600, flag: 'wx' });
      if (signal?.aborted) return failure('cancelled', 'Verification was cancelled before evidence publication.');
      await rename(staging, join(directory, id + '.json'));
      return evidence;
    } finally {
      await rm(lock, { recursive: true, force: true });
    }
  };
}

export function publicError(error) {
  if (error.code === 'ENOENT') return failure('setup_or_file_missing', 'A binding, dependency or evidence file is missing. Run doctor.');
  const safe = new Set([
    'Use a private, operator-owned state directory.', 'Invalid workspace binding.',
    'Workspace identity changed. Rebind from the terminal.', 'Cancelled.', 'Worker timed out.',
    'Kujo worker failed.', 'Worker output exceeded the size limit.', 'Evidence digest mismatch.',
    `Install Kujo ${runtimeVersion} and supply its absolute binary path.`,
    `Use the canonical Eval source files from ${evalRevision}.`,
  ]);
  return failure('local_operation_failed', safe.has(error.message) ? error.message : 'Local operation rejected. Check the private binding and run doctor.');
}
