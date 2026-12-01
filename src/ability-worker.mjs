import { containedLoop, loopEntries, loopRevision } from './loop-ability.mjs';
import { executeReviewedSource } from './source-execute.mjs';
import { readServices, serviceAbility, serviceEntries, serviceResult } from './service-abilities.mjs';
import { knowledgeJournal, workspaceAbility, workspaceEntries, workspaceResult } from './workspace-abilities.mjs';
import { openCodeAvailable, openCodeEntries, openCodeRevision, sourceReview, starter } from './opencode-ability.mjs';
import { foreman, foremanEntries, foremanTarget } from './foreman.mjs';
import { correlateRunledger, runledgerEntries, runledgerTarget } from './runledger-ability.mjs';
import { mcpCoreAbility, mcpCoreEntries } from './mcp-core-ability.mjs';
import { runtimeAbility, runtimeEntries } from './runtime-ability.mjs';
import { factoryCommand, factoryEntries } from './factories.mjs';
import { dispatchAbility, dispatchControl, dispatchEntries, dispatchRunState } from './dispatch-ability.mjs';
import { workcell, workcellEntries } from './workcell.mjs';
import { realpath, stat } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { abilityInput, containedFile, loadAdapter, verifyAdapter } from './ability.mjs';
import { boundedFile, digest, failure, identity, object, root } from './runtime.mjs';

function within(base, target) {
  const difference = relative(base, target);
  return !difference || (!difference.startsWith('../') && difference !== '..');
}

function validate(value, rule) {
  if (rule.type === 'object') {
    return object(value) && (rule.required || []).every(key => Object.hasOwn(value, key)) &&
      Object.entries(value).every(([key, item]) => Object.hasOwn(rule.properties || {}, key)
        ? validate(item, rule.properties[key]) : rule.additionalProperties !== false);
  }
  if (rule.enum && !rule.enum.includes(value)) return false;
  if (rule.type === 'string') return typeof value === 'string' && value.length >= (rule.minLength || 0) &&
    value.length <= (rule.maxLength ?? 8192) && (!rule.pattern || new RegExp(rule.pattern).test(value));
  if (rule.type === 'integer' || rule.type === 'number') return Number.isFinite(value) &&
    (rule.type !== 'integer' || Number.isSafeInteger(value)) && value >= (rule.minimum ?? -Infinity) &&
    value <= (rule.maximum ?? Infinity);
  if (rule.type === 'boolean') return typeof value === 'boolean';
  if (rule.type === 'array') return Array.isArray(value) && value.length <= (rule.maxItems ?? 64) &&
    value.length >= (rule.minItems || 0) && value.every(item => validate(item, rule.items || {}));
  return !rule.type;
}

const receiptSummary = receipt => ({
  receipt_id: receipt.receipt_id, invocation_id: receipt.invocation_id, ability_id: receipt.ability_id,
  definition_digest: receipt.definition_digest, status: receipt.status, duration_ms: receipt.duration_ms,
  policy: receipt.policy_decision.outcome, approval_state: receipt.approval_id ? 'consumed' : 'none',
  error_code: receipt.error?.code || null, host: receipt.metadata.host,
});

function outputFor(receipt) {
  // Keep diagnostics and raw command output in the private canonical receipt.
  const result = receipt.result;
  if (!object(result)) return undefined;
  if (receipt.ability_id === 'kujo.ability.catalog.list') return { abilities: result.abilities.length };
  if (receipt.ability_id === 'kujo.ability.receipts.list') return { receipts: result.receipts.map(receiptSummary) };
  if (receipt.ability_id === 'kujo.mcp.repository.profile') {
    return Object.fromEntries(['files_scanned', 'safe_operation_count', 'risky_operation_count', 'sensitive_path_count']
      .map(key => [key, result[key]]));
  }
  if (receipt.ability_id === 'kujo.mcp.manifest.validate') {
    return Object.fromEntries(['passed', 'error_count', 'checks_passed', 'checks_failed'].map(key => [key, result[key]]));
  }
  if (receipt.ability_id === 'kujo.foreman.change.analyze') {
    return { ok: result.ok, base_commit: result.base_commit, head_commit: result.head_commit,
      changed_files: result.changed_files };
  }
  if (receipt.ability_id === 'kujo.foreman.verification.plan') {
    return { ok: result.ok, checks: result.checks.map(({ id, name, command, required, capability }) =>
      ({ id, name, command, required, capability })) };
  }
  if (receipt.ability_id === 'kujo.foreman.repair.apply-bounded') {
    const { ok, code, before_digest, after_digest, applied_to_workspace } = result;
    return { ok, code, before_digest, after_digest, applied_to_workspace };
  }
  if (receipt.ability_id === 'kujo.foreman.verification.execute') {
    const { exit_code, output_digest, reason } = result.receipt;
    return { status: result.status, exit_code, output_digest, reason };
  }
  if (receipt.ability_id === 'kujo.foreman.release.judge') {
    return { disposition: result.disposition, evidence_complete: result.evidence_complete,
      required_checks: result.required_checks, blocker_count: result.blockers.length, evidence_origin: 'caller_supplied' };
  }
  if (receipt.ability_id.startsWith('kujo.opencode.source.')) return result;
  if (receipt.ability_id === 'kujo.opencode.starter.preview') {
    const { kind, digest, destination, files, creation_input } = result;
    return { kind, digest, destination, creation_input, files: files.map(({ path, sha256 }) => ({ path, sha256 })) };
  }
  if (receipt.ability_id.startsWith('kujo.opencode.starter.')) return result;
  if (receipt.ability_id.startsWith('kujo.opencode.knowledge.') || receipt.ability_id.startsWith('kujo.opencode.mcp.') ||
      ['kujo.hermes.mcp.make.execute', 'kujo.opencode.agents.smoke'].includes(receipt.ability_id)) {
    return workspaceResult(receipt.ability_id, result);
  }
  if (/^kujo[.]opencode[.](gateway|leash|watchdog)[.]/.test(receipt.ability_id)) return serviceResult(receipt.ability_id, result);
  const summary = { exit_code: result.exit_code };
  const payload = result.structured;
  for (const key of ['ok', 'status', 'runtime_version', 'passed', 'failed', 'incomplete', 'verdict', 'total', 'files_changed', 'score', 'gate']) {
    const val = payload?.[key];
    if (typeof val === 'number' || typeof val === 'boolean' || typeof val === 'string' && (/^[a-z_-]{1,32}$/.test(val) || key === 'runtime_version' && /^\d+\.\d+\.\d+$/.test(val))) {
      summary[key] = val;
    }
  }
  // Upstream handlers declare local artifact paths separately from command diagnostics.
  const runId = result.run_id || payload?.run_id || payload?.runId;
  if (typeof runId === 'string' && /^[A-Za-z0-9_.-]{1,128}$/.test(runId)) summary.run_id = runId;
  if (receipt.ability_id === 'kujo.dispatch.runs.list') summary.runs = payload?.runs;
  if (receipt.ability_id === 'kujo.dispatch.run.inspect' || receipt.ability_id === 'kujo.dispatch.checkpoint.decide') {
    summary.checkpoint = payload?.checkpoint;
  }
  if (Array.isArray(result.artifacts)) summary.artifact_count = result.artifacts.length;
  return summary;
}

async function openRuntime(request) {
  const { config, state, workspace, runtime } = request;
  if (JSON.stringify(await identity(workspace.path)) !== JSON.stringify(workspace)) throw new Error('Workspace identity changed.');
  await verifyAdapter(config.adapter);
  const { loadCatalog, profileAbilities } = await loadAdapter(config.adapter, 'lib/catalog.mjs');
  const catalog = await loadCatalog();
  const selected = 'kujo.profile.' + config.profile;
  const workcellSource = join(config.sourceRoot, 'workcell');
  const matrix = config.profile === 'full' ? JSON.parse(await boundedFile(join(root, 'manifests/abilities.json'), 1048576)) : null;
  const factories = matrix ? factoryEntries() : [];
  const extras = matrix ? [
    ...workcellEntries(matrix), ...factories, ...runtimeEntries(matrix), ...dispatchEntries(matrix),
    ...mcpCoreEntries(matrix), ...foremanEntries(matrix), ...runledgerEntries(matrix), ...openCodeEntries(matrix), ...workspaceEntries(matrix), ...serviceEntries(matrix), ...loopEntries(matrix),
  ] : [];
  if (extras.length) {
    const profile = catalog.profiles.find(item => item.id === selected);
    profile.ability_ids = [...profile.ability_ids, ...extras.map(item => item.definition.id)];
    catalog.abilities.push(...extras);
    catalog.sources.push(...[...new Set(extras.map(item => item.source).filter(Boolean))].map(id => ({ id })));
  }
  const sources = {};
  const rows = [];
  const unavailable = [];
  const canUseOpenCode = matrix && await openCodeAvailable(join(config.sourceRoot, 'kujo-opencode'));
  const serviceConfig = await readServices(config.serviceFile);
  const checkedSources = new Map();
  const checkedFiles = new Map();
  const exists = async (path, directory, checked) => {
    if (!checked.has(path)) {
      const local = await realpath(path).catch(() => null) === path;
      checked.set(path, local && (!directory || (await stat(path)).isDirectory()));
    }
    return checked.get(path);
  };
  for (const item of profileAbilities(catalog, selected)) {
    if (!item.source) { rows.push(item); continue; }
    const entry = catalog.sources.find(source => source.id === item.source);
    if (!entry) throw new Error('Ability dependency missing from canonical catalog.');
    const path = join(config.sourceRoot, entry.id);
    const secondary = item.adapter === 'mcp_core' ? join(config.sourceRoot, 'ability', 'ability.kujo')
      : item.adapter === 'contained_loop' ? join(workcellSource, 'bin', 'workcell') : null;
    if (!await exists(path, true, checkedSources) ||
        (secondary && !await exists(secondary, false, checkedFiles)) ||
        (['opencode_review', 'workspace_tools', 'service'].includes(item.adapter) && !canUseOpenCode) ||
        (item.adapter === 'contained_loop' && !config.loopImage) ||
        (item.service && !Object.hasOwn(serviceConfig.entries, item.service))) {
      unavailable.push({ id: item.definition.id, source: entry.id });
      continue;
    }
    sources[entry.id] = { path, expected_revision: entry.commit };
    rows.push(item);
  }
  const receiptsPath = join(state, 'receipts.jsonl');
  const inventory = { rows, unavailable, receiptsPath, serviceChecksum: serviceConfig.checksum };
  if (['list', 'inspect', 'receipt'].includes(request.action)) return inventory;

  const { FileAbilityState, LocalAbilityRuntime, digest: canonicalDigest } =
    await loadAdapter(config.adapter, '.generated/local-runtime.mjs');
  if (request.action === 'plan') return { ...inventory, canonicalDigest };

  const { handlers } = await loadAdapter(config.adapter, 'lib/executor.mjs');
  let canonicalHandlers;
  const app = new LocalAbilityRuntime({
    abilities: rows.map(item => ({ ...item, handlerId: item.definition.id + '.canonical-cli',
      handler: (input, context) => canonicalHandlers[item.adapter](input, context) })),
    profiles: catalog.profiles, profileId: selected,
    state: new FileAbilityState({ statePath: join(state, 'authority.json'), receiptsPath }),
  });
  canonicalHandlers = handlers({ project: workspace.path, runtime: app,
    config: { profile: selected, sources, receiptsPath, kujo_bin: runtime } });
  if (sources.dispatch) {
    const paths = await loadAdapter(config.adapter, 'lib/paths.mjs');
    const invoke = async (input, context) => {
      const cwd = await paths.safeExistingDirectory(workspace.path, input.path);
      return dispatchAbility(sources.dispatch.path, runtime, cwd, input, { ...context, paths });
    };
    canonicalHandlers.dispatch = invoke;
    canonicalHandlers.dispatch_run = invoke;
    canonicalHandlers.dispatch_control = async (input, context) => {
      const cwd = await paths.safeExistingDirectory(workspace.path, input.path);
      return dispatchControl(sources.dispatch.path, runtime, cwd, state, input, { ...context, paths });
    };
  }
  if (sources.workcell) {
    canonicalHandlers.workcell = (input, context) => workcell(workcellSource, runtime, workspace.path, state, input, context, config.dockerSocket);
  }
  if (sources.mcp) {
    canonicalHandlers.mcp_core = (input, context) => mcpCoreAbility(sources.mcp.path, join(config.sourceRoot, 'ability'),
      runtime, workspace.path, input, context);
  }
  if (sources['kujo-foreman']) {
    const paths = await loadAdapter(config.adapter, 'lib/paths.mjs');
    canonicalHandlers.foreman = async (input, context) => {
      const normalized = input.repository === undefined ? input
        : { ...input, repository: await paths.safeExistingDirectory(workspace.path, input.repository) };
      return foreman(sources['kujo-foreman'].path, runtime, normalized, { ...context, paths, state });
    };
  }
  if (sources.runledger) {
    const paths = await loadAdapter(config.adapter, 'lib/paths.mjs');
    canonicalHandlers.runledger_correlate = async (input, context) => {
      const cwd = await paths.safeExistingDirectory(workspace.path, input.path);
      return correlateRunledger(sources.runledger.path, runtime, cwd, input, { ...context, paths });
    };
  }
  if (sources['kujo-opencode']) {
    canonicalHandlers.opencode_review = async (input, context) => {
      const source = sources['kujo-opencode'].path;
      if (!await openCodeAvailable(source)) throw new Error('Use the reviewed Kujo OpenCode source at ' + openCodeRevision);
      if (context.definition.id.startsWith('kujo.opencode.starter.')) {
        return starter(source, config.sourceRoot, runtime, workspace.path, input, context);
      }
      if (context.definition.id === 'kujo.opencode.source.execute') {
        return executeReviewedSource(source, runtime, workspace.path, state, input, context);
      }
      return sourceReview(source, runtime, workspace.path, input, context);
    };
  }
  if (canUseOpenCode) {
    const adapter = join(config.sourceRoot, 'kujo-opencode');
    const paths = await loadAdapter(config.adapter, 'lib/paths.mjs');
    canonicalHandlers.workspace_tools = async (input, context) => {
      if (!await openCodeAvailable(adapter)) throw new Error('Use the reviewed Kujo OpenCode source at ' + openCodeRevision);
      const row = rows.find(item => item.definition.id === context.definition.id);
      return workspaceAbility({ adapter, source: sources[row.source].path, runtime, project: workspace.path,
        input, context, paths });
    };
  }
  if (canUseOpenCode) {
    const adapter = join(config.sourceRoot, 'kujo-opencode');
    canonicalHandlers.service = async (input, context) => {
      if (!await openCodeAvailable(adapter)) throw new Error('Use the reviewed Kujo OpenCode source at ' + openCodeRevision);
      return serviceAbility(adapter, config.serviceFile, input, context);
    };
  }
  if (sources['kujo-workflows'] && sources.workcell) {
    const paths = await loadAdapter(config.adapter, 'lib/paths.mjs');
    canonicalHandlers.contained_loop = (input, context) => containedLoop(
      sources['kujo-workflows'].path, workcellSource, runtime, workspace.path, state, input, { ...context, paths }, config.dockerSocket, config.loopImage);
  }
  canonicalHandlers.runtime = (input, context) => runtimeAbility(runtime, workspace.path, input, context);
  canonicalHandlers.factory = async (input, context) => {
    const operation = factories.find(item => item.definition.id === context.definition.id);
    const paths = await loadAdapter(config.adapter, 'lib/paths.mjs');
    return factoryCommand(sources[operation.source].path, workspace.path, input, {
      ...context, paths, state, browserCache: config.browserCache,
    });
  };
  return { ...inventory, app, canonicalDigest };
}

async function plan(request, runtime, envelope, item, signal) {
  const { workspace, config } = request;
  const { input, invocation, id } = envelope;
  if (!validate(input, item.definition.input_schema) || input.include_result === true) {
    throw new Error('Ability input does not match the canonical input schema or requests private diagnostics.');
  }
  const base = resolve(workspace.path, item.service ? '.' : input.path || '.');
  if (!within(workspace.path, base) || await realpath(base) !== base || !(await stat(base)).isDirectory()) {
    throw new Error('The selected Ability directory must be a real workspace directory.');
  }
  const evidence = {};
  for (const name of ['config', 'workflow_file', 'file', 'manifest', 'policy', 'log_file', 'proposal', 'flow', 'showcase', 'prompt_file', 'mission_file']) {
    if (typeof input[name] !== 'string' || !input[name]) continue;
    const target = containedFile(base, input[name]);
    if (await realpath(target) !== target) throw new Error('An Ability input path resolves through a symbolic link.');
    evidence[name] = digest(await boundedFile(target, 4 * 1024 * 1024));
  }
  if (id === 'kujo.dispatch.checkpoint.decide') {
    const paths = await loadAdapter(config.adapter, 'lib/paths.mjs');
    const current = await dispatchRunState(paths, base, input);
    evidence.dispatch_state = digest(current.bytes);
  }
  if (id === 'kujo.opencode.runledger.correlate') {
    const paths = await loadAdapter(config.adapter, 'lib/paths.mjs');
    evidence.runledger_record = (await runledgerTarget(paths, base, input)).checksum;
  }
  if (id === 'kujo.opencode.knowledge.recover') {
    const paths = await loadAdapter(config.adapter, 'lib/paths.mjs');
    evidence.knowledge_journal = await knowledgeJournal(paths, base, input.name);
  }
  if (id === 'kujo.foreman.repair.apply-bounded' ||
      (id === 'kujo.foreman.verification.execute' && input.check_id === 'verify-kujo-check')) {
    const paths = await loadAdapter(config.adapter, 'lib/paths.mjs');
    evidence.foreman_input = (await foremanTarget(paths, workspace.path, input, id)).checksum;
  }
  if (id === 'kujo.workflows.loop.run') {
    const paths = await loadAdapter(config.adapter, 'lib/paths.mjs');
    evidence.loop_revision = await loopRevision(paths, workspace.path, signal);
  }
  if (item.service) evidence.service_configuration = runtime.serviceChecksum;
  const definitionDigest = runtime.canonicalDigest(item.definition);
  const description = {
    ability_id: id, invocation, definition_digest: definitionDigest, effects: item.definition.effects,
    approval_required: item.definition.effects.some(effect => effect.kind !== 'read'),
    idempotency: item.definition.idempotency.mode, input, input_files_sha256: evidence,
    handling_revision: config.revision, profile_epoch: config.epoch, workspace_id: runtime.canonicalDigest(workspace),
  };
  return { ...description, plan_digest: runtime.canonicalDigest(description) };
}

async function main(request, signal) {
  signal.throwIfAborted();
  const runtime = await openRuntime(request);
  const { app, rows, unavailable } = runtime;
  const { action, input, workspace } = request;
  if (action === 'list') {
    const query = String(input.query || '').toLowerCase();
    const show = entry => !query || (entry.id + ' ' + (entry.title || '')).toLowerCase().includes(query);
    return { ok: true, profile: request.config.profile,
      abilities: rows.map(item => ({ id: item.definition.id, title: item.definition.title,
        effects: item.definition.effects.map(effect => effect.kind) })).filter(show),
      unavailable: unavailable.filter(show), source_mode: 'operator-selected-local' };
  }
  if (action === 'inspect') {
    const item = rows.find(entry => entry.definition.id === input.id);
    return item ? { ok: true, definition: item.definition, source: item.source || 'ability',
      revision: request.config.revision, ...(item.sourceDefinition ? { source_definition: item.sourceDefinition } : {}) } : failure('ability_not_exposed', 'Use an ID listed in the active profile.');
  }
  if (action === 'receipt') {
    if (typeof input.id !== 'string' || !/^receipt-[a-f0-9-]{36}$/.test(input.id)) {
      return failure('invalid_receipt_id', 'Supply a canonical receipt ID.');
    }
    const bytes = await boundedFile(runtime.receiptsPath, 9 * 1024 * 1024).catch(error => {
      if (error.code === 'ENOENT') return Buffer.alloc(0);
      throw error;
    });
    const records = bytes.toString().trim().split('\n');
    for (let index = records.length - 1; index >= 0; index--) {
      if (!records[index]) continue;
      const record = JSON.parse(records[index]);
      if (record.receipt_id === input.id) return { ok: true, receipt: record };
    }
    return failure('receipt_missing', 'Receipt is absent from the current workspace log. Check local archives.');
  }
  const envelope = abilityInput(input.request);
  const item = rows.find(entry => entry.definition.id === envelope.id);
  if (!item) return failure('ability_not_exposed', 'Use an ID listed in the active profile.');
  const preview = await plan(request, runtime, envelope, item, signal);
  if (action === 'plan') {
    const { input: reviewedInput, ...published } = preview;
    return { ok: true, plan: published };
  }

  if (preview.approval_required && preview.plan_digest !== input.planDigest) {
    return failure('ability_plan_changed', 'Recompute the plan and review the input file digests before approving execution.');
  }
  const principal = { type: 'workload', id: 'kiro', tenant_id: runtime.canonicalDigest(workspace),
    claims: { plan_digest: preview.plan_digest } };
  const call = { abilityId: envelope.id, invocationId: envelope.invocation, input: envelope.input, principal };
  if (action === 'approve') {
    if (!preview.approval_required) return failure('ability_approval_unneeded', 'This contract has read-only effects.');
    const approval = await app.requestApproval(call);
    return { ok: true, approval_id: approval.approval_id, expires_at_ms: approval.expires_at_ms };
  }
  if (action !== 'execute') throw new Error('Unsupported Ability operation.');
  signal.throwIfAborted();
  const value = await app.execute({
    abilityId: call.abilityId, input: call.input, signal,
    controls: { invocationId: call.invocationId, principal, host: 'kiro', surface: input.surface,
      approvalId: input.approvalId, idempotencyKey: envelope.invocation, files: preview.input_files_sha256 },
  });
  return { ok: value.ok, ...(value.code ? { code: value.code } : {}), ...(value.replayed ? { replayed: true } : {}),
    ...(value.receipt ? { receipt: receiptSummary(value.receipt), result: outputFor(value.receipt) } : {}) };
}

const controller = new AbortController();
const abort = () => controller.abort();
process.on('SIGTERM', abort);
process.on('SIGINT', abort);
try {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 65536) throw new Error('Ability request exceeded the safety limit.');
    chunks.push(chunk);
  }
  console.log(JSON.stringify(await main(JSON.parse(Buffer.concat(chunks)), controller.signal)));
} catch {
  console.log(JSON.stringify(failure('ability_request_failed', 'Check the adapter pin, profile, source paths and canonical input schema.')));
}
