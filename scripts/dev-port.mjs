/**
 * Development port guard for `npm run dev`.
 *
 * The renderer dev server port is FF_DEV_PORT (default 3000). Another project's
 * dev server on the same port used to be picked up silently: `wait-on` saw an
 * answer on localhost:3000 and Electron opened the FileFunky window on that
 * other app. So:
 *   node scripts/dev-port.mjs check     fails before anything starts when the port already answers;
 *   node scripts/dev-port.mjs electron  waits for the dev server, then starts Electron on the same port.
 * Vite itself runs with `strictPort`, so it never moves to another port either.
 */
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const port = Number(process.env.FF_DEV_PORT) || 3000;

/** True when anything accepts a connection on the port, over IPv4 or IPv6. */
function answers(host) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    socket.setTimeout(500);
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
    socket.once('error', () => resolve(false));
  });
}

/** Best-effort description of who holds the port (macOS/Linux only). */
function holder() {
  try {
    const pid = execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' }).trim().split('\n')[0];
    if (!pid) return '';
    const cwd = execFileSync('lsof', ['-a', '-p', pid, '-d', 'cwd', '-Fn'], { encoding: 'utf8' })
      .split('\n').find((l) => l.startsWith('n'))?.slice(1);
    return ` (pid ${pid}${cwd ? `, ${cwd}` : ''})`;
  } catch {
    return '';
  }
}

async function check() {
  const taken = (await answers('127.0.0.1')) || (await answers('::1'));
  if (!taken) return;
  console.error(
    `\nPort ${port} is already in use${holder()}.\n` +
      `The new FileFunky window would load whatever answers there (another project's dev server,\n` +
      `or a FileFunky dev copy already running). Stop it, or pick a free port:\n` +
      `  FF_DEV_PORT=3010 npm run dev\n`,
  );
  process.exit(1);
}

/**
 * macOS refuses notifications (UNErrorDomain error 1) from an app without a
 * sealed signature, and Electron from node_modules has only the linker's one.
 * An ad-hoc signature is enough; a reinstall of Electron drops it, hence here.
 */
function signForNotifications(binary) {
  if (process.platform !== 'darwin') return;
  const bundle = binary.slice(0, binary.indexOf('.app/') + 4);
  try {
    execFileSync('codesign', ['--verify', '--deep', bundle], { stdio: 'ignore' });
  } catch {
    try {
      execFileSync('codesign', ['--force', '--deep', '--sign', '-', bundle], { stdio: 'inherit' });
    } catch (error) {
      console.warn(`Electron not signed, no system notifications: ${error.message}`);
    }
  }
}

async function electron() {
  const waitOn = require('wait-on');
  await waitOn({ resources: [`http-get://localhost:${port}`], timeout: 120000 });
  const binary = require('electron');
  signForNotifications(binary);
  const child = spawn(binary, ['.'], {
    stdio: 'inherit',
    env: { ...process.env, FF_DEV_PORT: String(port) },
  });
  child.on('exit', (code) => process.exit(code ?? 0));
}

const mode = process.argv[2];
if (mode === 'check') await check();
else if (mode === 'electron') await electron();
else {
  console.error('usage: node scripts/dev-port.mjs check|electron');
  process.exit(2);
}
