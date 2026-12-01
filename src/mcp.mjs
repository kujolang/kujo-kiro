import { once } from 'node:events';
import { binding, publicError, service } from './workspace.mjs';
import { failure, object, requirementId, slug, version } from './runtime.mjs';

const schema = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const text = (maxLength, pattern) => ({ type: 'string', maxLength, ...(pattern ? { pattern } : {}) });
const id = text(128);
const spec = text(64, slug.source);
const requirement = text(8, requirementId.source);
const request = schema({ id, invocation: text(96, '^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$'), input: { type: 'object' } }, ['id', 'invocation', 'input']);
const kinds = ['ability', 'host-capability', 'factory', 'agent', 'skill', 'workflow'];
function tool(name, description, inputSchema, readOnlyHint = true) {
  return { name: 'kujo_' + name, description, inputSchema,
    outputSchema: { type: 'object' }, annotations: { readOnlyHint, destructiveHint: false, openWorldHint: false } };
}

const definitions = {
  doctor: tool('doctor', 'Check the local Kujo runtime, workspace and Eval configuration.', schema({})),
  discover: tool('catalog_discover', 'Search the pinned ecosystem inventory. Inspect an ID before choosing an operation.',
    schema({ query: text(120), kind: { type: 'string', enum: kinds }, offset: { type: 'integer', minimum: 0, maximum: 10000 } })),
  inspect: tool('catalog_inspect', 'Inspect a Kujo capability, its canonical source and available bindings.', schema({ id }, ['id'])),
  status: tool('spec_status', 'Trace Kiro requirements to tasks, checks and current local evidence.', schema({ spec, requirement }, ['spec'])),
  contract: tool('spec_contract', 'Preview the deterministic Eval suite for operator-bound criteria.', schema({ spec }, ['spec'])),
  verify: tool('spec_verify', 'Run pre-authorized local digest checks and create an evidence receipt.',
    schema({ spec, requirement }, ['spec']), false),
  'ability-list': tool('ability_list', 'List the installed canonical Abilities enabled by the operator profile.',
    schema({ query: text(120) })),
  'ability-inspect': tool('ability_inspect', 'Read the canonical schema and effects for an installed Ability.', schema({ id }, ['id'])),
  'ability-plan': tool('ability_plan', 'Prepare a digest-bound plan for an installed Ability before asking the operator to approve it.',
    schema({ request }, ['request'])),
  'ability-execute': tool('ability_execute', 'Run an installed Ability. Effectful calls require a terminal-issued, one-use approval.',
    schema({ request, planDigest: text(64, '^[a-f0-9]{64}$'), approvalId: text(64, '^approval-[a-f0-9-]{36}$') }, ['request']), false),
  evidence: tool('evidence', 'Read one local requirement verification receipt by ID.', schema({ id }, ['id'])),
};

function argumentsValid(input, contract) {
  if (!object(input) || !contract.required.every(key => Object.hasOwn(input, key))) return false;
  return Object.entries(input).every(([key, value]) => {
    const rule = Object.hasOwn(contract.properties, key) && contract.properties[key];
    if (!rule) return false;
    if (rule.type === 'object') return rule.properties ? argumentsValid(value, rule) : object(value);
    if (rule.type === 'integer') return Number.isInteger(value) && value >= rule.minimum && value <= rule.maximum;
    return typeof value === 'string' && (!rule.maxLength || value.length <= rule.maxLength) &&
      (!rule.enum || rule.enum.includes(value)) && (!rule.pattern || new RegExp(rule.pattern).test(value));
  });
}

const bindingPath = process.argv[2];
const call = service(bindingPath);
const versions = new Set(['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25']);
const active = new Map();
const lifecycle = new AbortController();
let protocol;
let closed = false;

function send(message) {
  if (!closed) process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
}
function error(id, code, message) { send({ id, error: { code, message } }); }
function response(id, result) { send({ id, result }); }

function disconnect() {
  if (closed) return;
  closed = true;
  lifecycle.abort();
  for (const controller of active.values()) controller.abort();
  process.stdin.destroy();
}
process.stdout.on('error', disconnect);
process.stdout.once('close', disconnect);
process.once('SIGTERM', disconnect);
process.once('SIGINT', disconnect);

async function dispatch(id, method, params, signal) {
  if (method === 'ping') return response(id, {});
  if (method === 'tools/list') {
    let verify = false;
    let ability = false;
    try {
      const config = await binding(bindingPath);
      ability = Boolean(config.enabled === true && config.ability);
      verify = Boolean(config.enabled === true && config.eval && Object.keys(config.bindings).length);
    } catch { /* Doctor remains discoverable with missing configuration. */ }
    return response(id, { tools: Object.entries(definitions).filter(([key]) => (key !== 'verify' || verify) && (!key.startsWith('ability-') || ability)).map(([, entry]) => entry) });
  }
  if (method !== 'tools/call') return error(id, -32601, 'Unknown method.');
  const entry = Object.entries(definitions).find(([, item]) => item.name === params.name);
  const input = Object.hasOwn(params, 'arguments') ? params.arguments : {};
  if (!entry || !argumentsValid(input, entry[1].inputSchema)) return error(id, -32602, 'Invalid tool or arguments.');
  const [operation] = entry;
  let result;
  try {
    result = await call(operation, operation === 'discover' ? { query: '', kind: '', offset: 0, ...input } : operation === 'ability-execute' ? { ...input, surface: 'mcp' } : input, signal);
  } catch (problem) {
    result = publicError(problem);
  }
  if (signal.aborted) result = failure('cancelled', 'The request was cancelled. Inspect local evidence before retrying.');
  const body = { content: [{ type: 'text', text: JSON.stringify(result) }], isError: result.ok === false };
  if (protocol >= '2025-06-18') body.structuredContent = result;
  response(id, body);
}

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function accept(line) {
  let request;
  try { request = JSON.parse(utf8.decode(line)); }
  catch { return error(null, -32700, 'Invalid JSON.'); }
  if (!object(request) || request.jsonrpc !== '2.0' || typeof request.method !== 'string') {
    return error(null, -32600, 'Invalid request.');
  }
  const { id, method, params = {} } = request;
  if (Object.hasOwn(request, 'id') && !(typeof id === 'string' || Number.isSafeInteger(id))) {
    return error(null, -32600, 'Invalid request ID.');
  }
  if (!object(params)) return id !== undefined && error(id, -32602, 'Invalid params.');
  if (id === undefined) {
    if (method === 'notifications/cancelled') active.get(params.requestId)?.abort();
    return;
  }
  if (active.has(id)) return error(null, -32600, 'Request ID is in use.');
  if (method === 'initialize') {
    if (protocol) return error(id, -32600, 'Already initialized.');
    if (typeof params.protocolVersion !== 'string' || !object(params.capabilities)) {
      return error(id, -32602, 'Invalid initialization parameters.');
    }
    protocol = versions.has(params.protocolVersion) ? params.protocolVersion : '2025-11-25';
    return response(id, { protocolVersion: protocol, capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'kujo-kiro', version } });
  }
  if (!protocol) return error(id, -32000, 'Initialize first.');
  if (active.size >= 4) return error(id, -32000, 'Too many active requests.');
  const controller = new AbortController();
  active.set(id, controller);
  dispatch(id, method, params, controller.signal).catch(() => error(id, -32603, 'Request failed.')).finally(() => active.delete(id));
}

let used = 0;
let dropping = false;
const frame = Buffer.alloc(32768);
try {
  for await (const part of process.stdin) {
    let start = 0;
    while (start < part.length) {
      const newline = part.indexOf(10, start);
      const end = newline < 0 ? part.length : newline;
      if (!dropping && used + end - start > frame.length) {
        dropping = true;
        error(null, -32600, 'Request exceeded 32 KiB.');
      }
      if (!dropping) {
        part.copy(frame, used, start, end);
        used += end - start;
      }
      if (newline === -1) break;
      if (used && !dropping) accept(frame.subarray(0, used));
      start = end + 1;
      used = 0;
      dropping = false;
      if (process.stdout.writableNeedDrain && !closed) {
        await once(process.stdout, 'drain', { signal: lifecycle.signal });
      }
    }
  }
} catch (problem) {
  if (!closed) throw problem;
} finally {
  disconnect();
}
