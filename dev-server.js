import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)));
const port = Number(process.env.PORT || 4173);
const assets = new Map([
  ['index.html', 'text/html; charset=utf-8'],
  ['styles.css', 'text/css; charset=utf-8'],
  ['app.js', 'text/javascript; charset=utf-8'],
  ['triage.js', 'text/javascript; charset=utf-8'],
]);
const securityHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; base-uri 'self'; object-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'",
};

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new RangeError('PORT must be an integer between 1 and 65535.');
}

function respond(response, status, body, method, contentType = 'text/plain; charset=utf-8') {
  const content = Buffer.isBuffer(body) ? body : Buffer.from(body);
  response.writeHead(status, {
    ...securityHeaders,
    'Content-Length': content.length,
    'Content-Type': contentType,
  });
  response.end(method === 'HEAD' ? undefined : content);
}

const server = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD');
    respond(response, 405, 'Method not allowed', request.method);
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url || '/', 'http://localhost').pathname);
  } catch {
    respond(response, 400, 'Invalid request path', request.method);
    return;
  }

  const requestedPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const filePath = resolve(root, requestedPath);
  const relativePath = relative(root, filePath);
  if (relativePath === '..' || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) {
    respond(response, 403, 'Forbidden', request.method);
    return;
  }

  const contentType = assets.get(relativePath.split(sep).join('/'));
  if (!contentType) {
    respond(response, 404, 'Not found', request.method);
    return;
  }

  try {
    const body = await readFile(filePath);
    respond(response, 200, body, request.method, contentType);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      respond(response, 404, 'Not found', request.method);
      return;
    }
    console.error('Could not serve the local preview asset.', error);
    respond(response, 500, 'Could not serve this file', request.method);
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`CampusCare preview: http://127.0.0.1:${port}`);
});
