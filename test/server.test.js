import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { connect } from 'node:net';
import { networkInterfaces } from 'node:os';
import { after, before, test } from 'node:test';

const PORT = 3000;

/** @type {import('node:child_process').ChildProcess} */
let app;

before(async () => {
  // Own process group: `npm start` is a chain of processes, all must stop after the tests.
  app = spawn('npm', ['start'], { detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  app.stdout?.on('data', (chunk) => (output += chunk));
  app.stderr?.on('data', (chunk) => (output += chunk));
  const deadline = Date.now() + 15_000;
  while (!output.includes(`http://127.0.0.1:${PORT}`)) {
    if (app.exitCode !== null || Date.now() > deadline) throw new Error(`npm start failed:\n${output}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
});

after(async () => {
  if (!app.pid || app.exitCode !== null) return;
  const exited = once(app, 'exit');
  process.kill(-app.pid, 'SIGTERM');
  await exited;
});

/**
 * @param {string} host
 * @returns {Promise<boolean>}
 */
function accepts(host) {
  return new Promise((resolve) => {
    const socket = connect({ host, port: PORT, timeout: 1000 });
    const finish = (/** @type {boolean} */ open) => {
      socket.destroy();
      resolve(open);
    };
    socket.on('connect', () => finish(true));
    socket.on('error', () => finish(false));
    socket.on('timeout', () => finish(false));
  });
}

test('T1 npm start serves GET /healthz with 200 and no data', async () => {
  const response = await fetch(`http://127.0.0.1:${PORT}/healthz`);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '');
});

test('T1 the server listens on 127.0.0.1 only', async () => {
  const others = Object.values(networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter((address) => address.family === 'IPv4' && !address.internal)
    .map((address) => address.address);
  assert.equal(await accepts('127.0.0.1'), true);
  for (const host of [...others, '::1']) assert.equal(await accepts(host), false, `${host} accepts connections`);
});
