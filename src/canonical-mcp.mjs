import { once } from 'node:events';
import { launchConnector } from './connectors.mjs';
import { binding } from './workspace.mjs';

const [path, name] = process.argv.slice(2);
try {
  const config = await binding(path);
  const child = await launchConnector(name, config);
  const original = JSON.stringify(config.connectors[name]);
  let stopped = false;
  const stop = () => {
    if (stopped || !child.pid) return;
    stopped = true;
    try { process.kill(-child.pid, 'SIGTERM'); } catch {}
    const deadline = setTimeout(() => {
      try { process.kill(-child.pid, 'SIGKILL'); } catch {}
    }, 3000);
    deadline.unref();
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  const monitor = setInterval(async () => {
    try {
      const current = await binding(path);
      if (!current.enabled || JSON.stringify(current.connectors?.[name]) !== original) stop();
    } catch { stop(); }
  }, 2000);
  monitor.unref();
  try {
    const [code] = await once(child, 'close');
    process.exitCode = code || 0;
  } finally { clearInterval(monitor); }
} catch {
  process.stderr.write('Kujo connector is unavailable. Check its local workspace binding and upstream installation.\n');
  process.exitCode = 1;
}
