import { realpath } from 'node:fs/promises';
import { loadAdapter } from './ability.mjs';
import { boundedFile, digest, object } from './runtime.mjs';

const operations = {
  'kujo.opencode.gateway.list': ['gateway', 'listGateway'],
  'kujo.opencode.gateway.call': ['gateway', 'callGateway'],
  'kujo.opencode.leash.status': ['leash', 'leashStatus'],
  'kujo.opencode.leash.deliver': ['leash', 'deliverLeash'],
  'kujo.opencode.watchdog.read': ['watchdog', 'readWatchdog'],
};
const prefixes = { gateway: 'KUJO_ABILITY_GATEWAY', leash: 'KUJO_LEASH', watchdog: 'KUJO_WATCHDOG' };

export function serviceEntries(matrix) {
  return matrix.abilities.filter(row => Object.hasOwn(operations, row.id)).map(row => ({
    definition: row.source_variants.find(variant => variant.repository === 'kujo-opencode').definition,
    adapter: 'service', source: 'kujo-opencode', service: operations[row.id][0],
    tool: { name: row.id.replaceAll('.', '_'), description: row.title },
  }));
}

export async function readServices(path) {
  if (!path) return { entries: {}, checksum: null };
  if (await realpath(path) !== path) throw new Error('Use a regular private service file.');
  const bytes = await boundedFile(path, 16384, true);
  const entries = JSON.parse(bytes);
  if (!object(entries) || Object.entries(entries).some(([name, value]) => {
    if (!Object.hasOwn(prefixes, name) || !object(value) || typeof value.origin !== 'string' ||
        Object.keys(value).some(key => !['origin', 'token', 'audience', ...(name === 'gateway' ? ['allow'] : [])].includes(key))) return true;
    const target = new URL(value.origin);
    const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname);
    return target.username || target.password || target.pathname !== '/' || target.search || target.hash ||
      !(target.protocol === 'https:' || loopback && target.protocol === 'http:') ||
      ['token', 'audience'].some(key => value[key] !== undefined &&
        (typeof value[key] !== 'string' || !/^[!-~]{1,4096}$/.test(value[key]))) ||
      (name === 'gateway' && (!Array.isArray(value.allow) || value.allow.length > 64 ||
        value.allow.some(id => typeof id !== 'string' || !/^[a-z0-9][a-z0-9.-]{2,199}$/.test(id))));
  })) throw new Error('Use an owner-private service file with valid origins and a Gateway Ability allowlist.');
  return { entries, checksum: digest(bytes) };
}

export async function serviceAbility(source, serviceFile, input, context) {
  const id = context.definition.id;
  const [name, operation] = operations[id];
  const { entries, checksum } = await readServices(serviceFile);
  if (!entries[name] || checksum !== context.controls.files.service_configuration) {
    throw Object.assign(new Error('Service configuration changed. Review the current destination.'),
      { code: 'kiro_service_configuration_changed' });
  }
  const settings = entries[name];
  const prefix = prefixes[name];
  const env = { [prefix + '_URL']: settings.origin, [prefix + '_TOKEN']: settings.token, [prefix + '_AUDIENCE']: settings.audience };
  const options = { env, signal: context.signal };
  if (name === 'gateway') {
    const { listGateway, callGateway } = await loadAdapter(source, 'lib/gateway.mjs');
    const allowed = tool => settings.allow.includes(tool?.abilityId);
    if (operation === 'listGateway') {
      const result = await listGateway(options);
      return { origin: result.origin, tools: result.tools.filter(allowed) };
    }
    if (!allowed(input.tool)) throw Object.assign(new Error('The Gateway Ability is outside the operator allowlist.'),
      { code: 'kiro_service_ability_denied' });
    return callGateway(input, options);
  }
  if (name === 'leash') {
    const { leashStatus, deliverLeash } = await loadAdapter(source, 'lib/leash.mjs');
    return operation === 'leashStatus' ? leashStatus(env) : deliverLeash(input, options);
  }
  const { readWatchdog } = await loadAdapter(source, 'lib/watchdog-read.mjs');
  return readWatchdog(input, options);
}

export function serviceResult(id, result) {
  if (id === 'kujo.opencode.gateway.call') {
    return { origin: result.origin, remote_status: result.remote_status, remote_receipt_id: result.receipt.receipt_id };
  }
  if (id === 'kujo.opencode.watchdog.read') {
    return { origin: result.origin, http_status: result.http_status, operation: result.operation };
  }
  return result;
}
