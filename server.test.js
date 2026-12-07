import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer as createProbeServer } from 'node:http';
import { spawn } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const serverFile = fileURLToPath(new URL('../dev-server.js', import.meta.url));
const projectRoot = fileURLToPath(new URL('../', import.meta.url));

async function unusedPort() {
  const server = createProbeServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  return port;
}

test('local HTTP server exposes the static app safely for browser testing', async (t) => {
  const port = await unusedPort();
  const server = spawn(process.execPath, [serverFile], {
    cwd: projectRoot,
    env: { ...process.env, PORT: String(port) },
    stdio: 'ignore',
  });
  t.after(() => {
    if (server.exitCode === null) {
      server.kill();
      return once(server, 'exit');
    }
    return undefined;
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  let pageResponse;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      pageResponse = await fetch(baseUrl);
      break;
    } catch (error) {
      if (server.exitCode !== null) throw new Error('Local preview server exited before it became ready.', { cause: error });
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  assert.ok(pageResponse, 'local preview server should become ready');
  assert.equal(pageResponse.status, 200);
  assert.match(pageResponse.headers.get('content-security-policy'), /script-src 'self'/);
  assert.match(pageResponse.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(pageResponse.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(pageResponse.headers.get('x-frame-options'), 'DENY');
  assert.equal(pageResponse.headers.get('referrer-policy'), 'no-referrer');
  const html = await pageResponse.text();
  assert.match(html, /<script type="module" src="app\.js"><\/script>/);
  assert.match(html, /http-equiv="Content-Security-Policy"/);

  const appResponse = await fetch(`${baseUrl}/app.js`);
  assert.equal(appResponse.status, 200);
  assert.match(appResponse.headers.get('content-type'), /javascript/);
  assert.match(await appResponse.text(), /from '\.\/triage\.js'/);

  const forbidden = await fetch(`${baseUrl}/..%2fpackage.json`);
  assert.equal(forbidden.status, 403);
  const privateFile = await fetch(`${baseUrl}/package.json`);
  assert.equal(privateFile.status, 404);
  const rejectedMethod = await fetch(baseUrl, { method: 'POST' });
  assert.equal(rejectedMethod.status, 405);
});
