// HTTP: static files, security headers, and passing requests to the routes in api.js.
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { routes } from './api.js';
import { adminFromToken, GuessLimiter } from './auth.js';
import { BadRequest } from './validate.js';

const MAX_BODY = 1024 * 1024;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ps1': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
};
const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; frame-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cache-Control': 'no-store',
};

// Every file is loaded at start, so a request can never reach anything else on the disk.
function loadFiles(folder, prefix) {
  const base = fileURLToPath(new URL(`../${folder}`, import.meta.url));
  return readdirSync(base, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => {
    const file = join(entry.parentPath, entry.name);
    const name = relative(base, file).replaceAll('\\', '/');
    return [prefix + name, { body: readFileSync(file), type: TYPES[extname(file)] || 'application/octet-stream' }];
  });
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new BadRequest('That is too large.');
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return {};
  if ((req.headers['content-type'] || '').startsWith('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(text));
  try {
    const body = JSON.parse(text);
    if (body && typeof body === 'object') return body;
  } catch { /* handled below */ }
  throw new BadRequest('The request could not be read.');
}

function findRoute(method, path) {
  const exact = routes[`${method} ${path}`];
  if (exact) return { route: exact };
  const match = path.match(/^(.*)\/(\d{1,15})$/);
  const route = match && routes[`${method} ${match[1]}/:id`];
  return route ? { route, id: Number(match[2]) } : {};
}

const cookie = (req, name) => (req.headers.cookie || '').split(/;\s*/).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1) || '';

export function createApp({ db, setupCode, publicUrl = '', trustProxy = false }) {
  const files = new Map([...loadFiles('public', '/'), ...loadFiles('agent', '/agent/')]);
  files.set('/', files.get('/index.html'));
  const limiter = new GuessLimiter();
  const secure = publicUrl.startsWith('https://');
  const publicHost = publicUrl ? new URL(publicUrl).host : '';

  // Browsers send Origin with every write. Requests from another site are refused.
  function sameOrigin(req) {
    try {
      const { host } = new URL(req.headers.origin);
      return host === (publicHost || req.headers.host);
    } catch {
      return false;
    }
  }

  function clientIp(req) {
    const forwarded = trustProxy && req.headers['x-forwarded-for'];
    return forwarded ? forwarded.split(',').at(-1).trim() : req.socket.remoteAddress;
  }

  async function answer(req) {
    const url = new URL(req.url, 'http://localhost');
    const { route, id } = findRoute(req.method, url.pathname);
    if (!route) {
      const file = req.method === 'GET' && files.get(url.pathname);
      return file ? { status: 200, text: file.body, headers: { 'Content-Type': file.type } } : { status: 404, body: { error: 'Not found.' } };
    }
    if (req.method !== 'GET' && !route.agent && !sameOrigin(req)) {
      return { status: 403, body: { error: 'This request came from another address. Check that PUBLIC_URL matches the address in your browser.' } };
    }
    const token = cookie(req, 'sigherd');
    const admin = adminFromToken(db, token);
    if (!admin && !route.open) return { status: 401, body: { error: 'Please sign in.' } };
    return route.run({
      db, admin, token, id, setupCode, limiter, secure,
      ip: clientIp(req),
      query: url.searchParams,
      bearer: (req.headers.authorization || '').replace(/^Bearer /, ''),
      body: req.method === 'GET' ? {} : await readBody(req),
    });
  }

  return createServer(async (req, res) => {
    let result;
    try {
      result = await answer(req);
    } catch (error) {
      if (!(error instanceof BadRequest)) console.error(error);
      result = error instanceof BadRequest
        ? { status: 400, body: { error: error.message } }
        : { status: 500, body: { error: 'Something went wrong on the server. See its log.' } };
    }
    const { status, body, text, headers } = result;
    const transport = secure ? { 'Strict-Transport-Security': 'max-age=31536000' } : {};
    res.writeHead(status, { ...HEADERS, ...transport, 'Content-Type': 'application/json; charset=utf-8', ...headers });
    res.end(text ?? JSON.stringify(body));
  });
}
