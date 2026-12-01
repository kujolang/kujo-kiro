import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open, realpath, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const version = '0.1.0';
export const runtimeVersion = '1.10.0';
export const evalRevision = 'aadd932ed46a6a78eb4d5ee51bddc46ebe0ed9d2';
export const hex = /^[a-f0-9]{64}$/;
export const slug = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
export const bindingBytes = 65536;
export const settingsBytes = 131072;
export const requirementId = /^\d{1,8}$/;
export const idPattern = /^\d{1,8}\.\d{1,8}$/;
export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const failure = (code, message) => ({ ok: false, code, message });

const evalSources = {
  'src/checks.kujo': '524572979a859f6e059455e8e505d7b2f7d42518fbef10d19d394b186c1b8f35',
  'src/common.kujo': '66641d0d2f8a2252b9e324193277e5d4ff7f6e065e19795191135148d81eba8e',
};

export async function boundedFile(path, limit, privateFile = false) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > limit || (privateFile &&
        (info.uid !== process.getuid() || (info.mode & 0o077) !== 0 || info.nlink !== 1))) {
      throw new Error('File is unsafe or too large.');
    }
    const buffer = Buffer.alloc(info.size + 1);
    let used = 0;
    do {
      const { bytesRead } = await file.read(buffer, used, buffer.length - used, used);
      if (!bytesRead) break;
      used += bytesRead;
    } while (used < info.size);
    if (used !== info.size) throw new Error('File changed or exceeded the byte limit.');
    return buffer.subarray(0, used);
  } finally {
    await file.close();
  }
}

export async function identity(path) {
  const name = await realpath(path);
  const info = await stat(name);
  if (!info.isDirectory()) throw new Error('Workspace must be a directory.');
  return { path: name, device: String(info.dev), inode: String(info.ino) };
}

export async function privateDirectory(path) {
  const name = await realpath(path);
  const info = await stat(name);
  if (name !== path || !info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077) !== 0) {
    throw new Error('Use a private, operator-owned state directory.');
  }
}

export function run(command, argv, input, {
  cwd = root, signal, moduleRoot, timeout = 8000, environment = {}, captureExit = false, group = true, abortGrace = 0,
} = {}) {
  return new Promise((done, reject) => {
    if (signal?.aborted) return reject(cancelled());
    const data = input === undefined ? undefined : JSON.stringify(input);
    const child = spawn(command, argv, {
      cwd,
      env: { PATH: '/usr/bin:/bin', LANG: 'C', ...(moduleRoot ? { KUJO_MODULE_PATH: moduleRoot } : {}), ...environment },
      detached: group, stdio: ['pipe', 'pipe', 'ignore'],
    });
    const chunks = [];
    let size = 0;
    let stopped;
    let escalation;
    function kill(signal, descendants = group) {
      if (!child.pid) return;
      if (!descendants) child.kill(signal);
      else {
        try { process.kill(-child.pid, signal); } catch { child.kill(signal); }
      }
    }
    function stop(reason, grace = 0) {
      if (stopped) return;
      stopped = reason;
      if (!grace) return kill('SIGKILL');
      kill('SIGTERM', false);
      escalation = setTimeout(() => kill('SIGKILL'), grace);
    }
    const abort = () => stop(cancelled(), abortGrace);
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => stop(new Error('Worker timed out.')), timeout);
    child.stdout.on('data', part => {
      if (stopped) return;
      size += part.length;
      if (size > 524288) stop(new Error('Worker output exceeded the size limit.'));
      else chunks.push(part);
    });
    child.stdin.on('error', () => {});
    child.on('error', () => { stopped ??= new Error('Could not start the trusted local runtime.'); });
    child.once('close', code => {
      clearTimeout(timer);
      clearTimeout(escalation);
      signal?.removeEventListener('abort', abort);
      if (stopped || code === null || !captureExit && code !== 0) {
        reject(stopped || new Error('Kujo worker failed.'));
        return;
      }
      const stdout = Buffer.concat(chunks).toString();
      done(captureExit ? { code, stdout } : stdout);
    });
    child.stdin.end(data);
  });
}

function cancelled() {
  return Object.assign(new Error('Cancelled.'), { name: 'AbortError' });
}

export async function checkRuntime(runtime) {
  if ((await run(runtime, ['--version'])).trim() !== `kujo ${runtimeVersion}`) {
    throw new Error(`Install Kujo ${runtimeVersion} and supply its absolute binary path.`);
  }
}

export async function worker(runtime, entry, input, options) {
  const argv = ['run', '--interpreter', '--isolated-imports', '--untrusted', '--allow-fs-read',
    ...(entry === 'evaluate.kujo' ? ['--allow-shell-exec'] : []), join(root, 'src', entry)];
  return JSON.parse(await run(runtime, argv, input, options));
}

export async function checkEval(path) {
  for (const [file, expected] of Object.entries(evalSources)) {
    const target = join(path, file);
    if (await realpath(target) !== target || digest(await boundedFile(target, 524288)) !== expected) {
      throw new Error(`Use the canonical Eval source files from ${evalRevision}.`);
    }
  }
}

export function validatePolicy(policy) {
  if (!object(policy)) throw new Error('Bindings must be a JSON object keyed by spec folder.');
  let total = 0;
  for (const [spec, bindings] of Object.entries(policy)) {
    if (!slug.test(spec) || !object(bindings)) throw new Error('Invalid spec binding.');
    for (const [id, binding] of Object.entries(bindings)) {
      if (++total > 128 || !idPattern.test(id) || !object(binding)) throw new Error('Invalid criterion binding.');
      if (typeof binding.binding_sha256 !== 'string' || !hex.test(binding.binding_sha256)) {
        throw new Error('Bindings must pin the requirement and criterion digest from spec status.');
      }
      if (binding.kind === 'file_sha256') {
        const path = binding.path;
        if (Object.keys(binding).length !== 4 || typeof path !== 'string' || path.length > 200 ||
            !path.split('/').every(part => /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(part)) ||
            path.split('/').some(part => /^(env|secret|credentials|token)([._-]|$)|\.(pem|key|p12|pfx)$/i.test(part)) ||
            typeof binding.expected !== 'string' || !hex.test(binding.expected)) throw new Error('Invalid digest binding.');
      } else if (!['human_review', 'independent_review', 'executable_test', 'unverifiable'].includes(binding.kind) ||
          Object.keys(binding).length !== 2) throw new Error('Unsupported binding kind.');
    }
  }
  return policy;
}

export function absoluteFile(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || resolve(value) !== value) {
    throw new Error('Supply a normalized absolute path.');
  }
  return value;
}
