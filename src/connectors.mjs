import { spawn } from 'node:child_process';
import { realpath } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { boundedFile, object, privateDirectory } from './runtime.mjs';

const connectors = {
  software: { server: 'kujo-software-factory', script: 'bin/software-factory.mjs' },
  collaboration: { server: 'kujo-collaboration', script: 'bin/collaboration.mjs' },
};
const controls = ['prepare', 'submit', 'cancel', 'request-approval'];

export function serverName(name) {
  return connectors[name]?.server;
}

async function external(path, workspace) {
  const canonical = await realpath(path);
  const relativePath = relative(workspace, canonical);
  if (!relativePath || !relativePath.startsWith('../') && relativePath !== '..') {
    throw new Error('Canonical connectors and their state must live outside the workspace.');
  }
  return canonical;
}

export async function configureConnectors(workspace, previous, values) {
  const next = { ...previous };
  for (const [name, option] of [['software', 'software-factory'], ['collaboration', 'collaboration']]) {
    if (values[option] === 'off') { delete next[name]; continue; }
    if (values[option]) next[name] = { ...next[name], checkout: await external(values[option], workspace) };
    if (!next[name]) continue;
    const script = join(next[name].checkout, connectors[name].script);
    if (await external(script, workspace) !== script) throw new Error('Connector launcher must be a real local file.');
    await boundedFile(script, 524288);
  }
  if (next.software && values['factory-grant'] === 'off') delete next.software.grant;
  else if (values['factory-grant'] || values['factory-actions']) {
    if (!next.software || !values['factory-grant'] || !values['factory-actions']) {
      throw new Error('Software Factory control requires both an operator grant and named launch actions.');
    }
    const actions = values['factory-actions'].split(',');
    if (new Set(actions).size !== actions.length || actions.some(action => !controls.includes(action))) {
      throw new Error('Unknown Software Factory control action.');
    }
    const grant = await external(values['factory-grant'], workspace);
    const data = JSON.parse(await boundedFile(grant, 65536, true));
    if (!object(data) || data.schema !== 'kujo.factory.control-grant/v1' ||
        !Array.isArray(data.actions) || actions.some(action => !data.actions.includes(action))) {
      throw new Error('Factory launch actions must fit the private upstream control grant.');
    }
    next.software.grant = { file: grant, actions };
  }
  if (next.collaboration) {
    const state = values['collaboration-db'] || next.collaboration.state;
    const id = values['collaboration-workspace'] || next.collaboration.id;
    if (!state || typeof id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/.test(id)) {
      throw new Error('Collaboration needs a private database directory and canonical workspace ID.');
    }
    const path = await external(state, workspace);
    await privateDirectory(path);
    next.collaboration.state = path;
    next.collaboration.id = id;
  }
  return next;
}

export async function launchConnector(name, config) {
  const entry = connectors[name];
  if (!entry) throw new Error('Unknown canonical connector.');
  const source = config.connectors?.[name];
  if (!config.enabled || !source) throw new Error('Canonical connector is disabled.');
  const script = join(source.checkout, entry.script);
  if (await realpath(script) !== script) throw new Error('Canonical launcher changed.');
  const args = [script];
  if (name === 'software') {
    if (source.grant) args.push('mcp-control', '--capability', source.grant.file, '--allow', source.grant.actions.join(','));
    else args.push('mcp');
  } else {
    await privateDirectory(source.state);
    args.push('mcp', source.state, source.id);
  }
  return spawn(process.execPath, args, {
    cwd: source.checkout,
    env: { HOME: config.state, PATH: '/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin:/opt/homebrew/bin', LANG: 'C',
      KUJO_BIN: config.runtime, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0' },
    stdio: ['inherit', 'inherit', 'ignore'], detached: true,
  });
}
