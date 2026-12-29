// Runs the real server on a free port with an in-memory database.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/db.js';

const db = openDatabase();
const server = createApp({ db, setupCode: 'abc123' });
const PASSWORD = 'correct horse battery';
let base, cookie, agentKey;

before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

async function call(method, path, body, { headers = {}, signedIn = true, origin = base } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { ...(signedIn && cookie ? { cookie } : {}), ...(origin ? { origin } : {}), 'content-type': 'application/json', ...headers },
    body: body && (typeof body === 'string' ? body : JSON.stringify(body)),
  });
  const text = await response.text();
  let data = text;
  try { data = JSON.parse(text); } catch { /* not JSON */ }
  return { status: response.status, data, headers: response.headers };
}
const agent = (method, path, body, key = agentKey) => call(method, path, body, { signedIn: false, origin: null, headers: { authorization: `Bearer ${key}` } });
const keepCookie = ({ headers }) => { cookie = headers.get('set-cookie').split(';')[0]; };

test('setup needs the code from the log and only works once', async () => {
  const account = { email: 'Admin@Example.com', password: PASSWORD };
  assert.equal((await call('GET', '/api/status')).data.setup, true);
  assert.equal((await call('POST', '/api/setup', { ...account, code: 'wrong' })).status, 403);
  assert.equal((await call('POST', '/api/setup', { ...account, code: 'abc123', password: 'short' })).status, 400);
  const done = await call('POST', '/api/setup', { ...account, code: 'abc123' });
  assert.equal(done.status, 200);
  assert.match(done.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  keepCookie(done);
  assert.equal((await call('POST', '/api/setup', { ...account, code: 'abc123' })).status, 409);
  assert.equal((await call('GET', '/api/status')).data.email, 'admin@example.com');
});

test('everything else needs a sign-in and the right origin', async () => {
  for (const path of ['settings', 'staff', 'staff-export', 'designs', 'banners', 'pcs']) {
    assert.equal((await call('GET', `/api/${path}`, null, { signedIn: false })).status, 401, path);
  }
  assert.equal((await call('POST', '/api/agent-key', {}, { signedIn: false })).status, 401);
  assert.equal((await call('POST', '/api/staff', {}, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('POST', '/api/staff', {}, { origin: null })).status, 403);
});

test('pages, scripts and the agent are served, and nothing else on the disk', async () => {
  for (const path of ['/', '/main.js', '/views/staff.js', '/style.css', '/fonts/geist.woff2', '/agent/Install-SigHerd.ps1', '/agent/SigHerd-Agent.ps1']) {
    assert.equal((await call('GET', path)).status, 200, path);
  }
  for (const path of ['/package.json', '/../package.json', '/%2e%2e/package.json', '/server/index.js', '/data/sigherd.db']) {
    assert.equal((await call('GET', path)).status, 404, path);
  }
  assert.match((await call('GET', '/')).headers.get('content-security-policy'), /default-src 'none'/);
});

test('settings are checked', async () => {
  const good = { company: 'Harbourline & Co', website: 'https://harbourline.example/', phone: '+1 555 0100', logo: 'https://harbourline.example/logo.png', logo_width: 180 };
  assert.equal((await call('PUT', '/api/settings', good)).status, 200);
  assert.equal((await call('PUT', '/api/settings', { ...good, logo: 'javascript:alert(1)' })).status, 400);
  assert.equal((await call('PUT', '/api/settings', { ...good, logo_width: 9000 })).status, 400);
  const { data } = await call('GET', '/api/settings');
  assert.equal(data.company, 'Harbourline & Co');
  assert.equal('agent_key_hash' in data, false);
});

test('staff can be added, edited and deleted', async () => {
  const sarah = { email: 'Sarah@Example.com', name: 'Sarah <b>Mitchell</b>', title: 'Operations Manager' };
  assert.equal((await call('POST', '/api/staff', sarah)).status, 200);
  assert.equal((await call('POST', '/api/staff', sarah)).status, 400);
  assert.equal((await call('POST', '/api/staff', { email: 'nope', name: 'X' })).status, 400);
  const [person] = (await call('GET', '/api/staff')).data;
  assert.equal((await call('PUT', `/api/staff/${person.id}`, { ...sarah, mobile: '+1 555 0142' })).status, 200);
  assert.equal((await call('PUT', '/api/staff/999', { ...sarah, email: 'z@example.com' })).status, 404);
  assert.equal((await call('GET', '/api/staff')).data[0].mobile, '+1 555 0142');
});

test('CSV import adds and updates, and changes nothing when a row is wrong', async () => {
  const csv = '\uFEFFEmail;Name;Title\r\nsarah@example.com;Sarah Mitchell;"Head of; Operations"\r\ntom@example.com;Tom Becker;Driver\r\n\r\n';
  assert.deepEqual((await call('POST', '/api/staff-import', { csv })).data, { count: 2 });
  const people = (await call('GET', '/api/staff')).data;
  assert.deepEqual(people.map(({ name, title }) => [name, title]), [['Sarah Mitchell', 'Head of; Operations'], ['Tom Becker', 'Driver']]);
  assert.equal(people[0].mobile, '+1 555 0142', 'a column missing from the file is left alone');
  const bad = await call('POST', '/api/staff-import', { csv: 'email,name\nnew@example.com,New\nbroken,Bad' });
  assert.equal(bad.status, 400);
  assert.match(bad.data.error, /^Row 3:/);
  assert.equal((await call('GET', '/api/staff')).data.length, 2);
  assert.match((await call('GET', '/api/staff-export')).data, /^email,name,title,phone,mobile\r\nsarah@example.com,Sarah Mitchell,"Head of; Operations",,\+1 555 0142/);
});

test('the agent needs the current key', async () => {
  assert.equal((await agent('GET', '/agent/signature?email=sarah@example.com', null, '')).status, 401);
  agentKey = (await call('POST', '/api/agent-key', {})).data.key;
  assert.equal((await agent('GET', '/agent/signature?email=sarah@example.com')).status, 200);
  const old = agentKey;
  agentKey = (await call('POST', '/api/agent-key', {})).data.key;
  assert.equal((await agent('GET', '/agent/signature?email=sarah@example.com', null, old)).status, 401);
  assert.equal((await agent('GET', '/agent/signature?email=stranger@example.com')).status, 404);
  assert.equal((await agent('GET', '/api/staff')).status, 401, 'the agent key does not open the portal');
});

test('signatures are filled in, escaped, and hide empty lines', async () => {
  const { data } = await agent('GET', '/agent/signature?email=SARAH@example.com');
  assert.match(data.html, /<b style="font-size:13pt;">Sarah Mitchell<\/b>/);
  assert.match(data.html, /Harbourline &amp; Co/);
  assert.match(data.html, /Phone: \+1 555 0100/, 'falls back to the company phone');
  assert.match(data.html, /width="180"/);
  assert.doesNotMatch(data.html, /\{\{/);
  assert.match(data.text, /^Regards,\r\n\r\nSarah Mitchell\r\n/);
  assert.doesNotMatch((await agent('GET', '/agent/signature?email=tom@example.com')).data.html, /Mobile/);
});

test('banners show only between their dates', async () => {
  const day = (offset) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString('sv-SE');
  const banner = { name: 'Safety Week', image_url: 'https://example.com/b.png', link_url: 'https://example.com/', start_date: day(-1), end_date: day(1) };
  assert.equal((await call('POST', '/api/banners', { ...banner, end_date: day(-5) })).status, 400);
  await call('POST', '/api/banners', banner);
  await call('POST', '/api/banners', { ...banner, name: 'Later', start_date: day(5), end_date: day(9) });
  assert.match((await agent('GET', '/agent/signature?email=tom@example.com')).data.html, /alt="Safety Week"/);
  const list = (await call('GET', '/api/banners')).data;
  assert.deepEqual(list.map(({ name, showing }) => [name, showing]), [['Later', false], ['Safety Week', true]]);
  assert.equal((await call('DELETE', `/api/banners/${list[1].id}`)).status, 200);
  assert.doesNotMatch((await agent('GET', '/agent/signature?email=tom@example.com')).data.html, /Safety Week/);
});

test('designs: copy, default, delete and preview', async () => {
  const [standard] = (await call('GET', '/api/designs')).data;
  assert.equal((await call('DELETE', `/api/designs/${standard.id}`)).status, 400);
  const { id } = (await call('POST', '/api/designs', { name: 'Short', html: '<p>{{name}}</p>' })).data;
  assert.equal((await call('POST', '/api/designs', { name: 'Short', html: 'x' })).status, 400);
  await call('POST', `/api/default-design/${id}`, {});
  assert.equal((await agent('GET', '/agent/signature?email=tom@example.com')).data.html, '<p>Tom Becker</p>');
  await call('POST', `/api/default-design/${standard.id}`, {});
  assert.equal((await call('DELETE', `/api/designs/${id}`)).status, 200);
  const preview = await call('POST', '/api/preview', 'html=%3Cp%3E%7B%7Bname%7D%7D%3C%2Fp%3E', { headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.match(preview.data, /<p>Sarah Mitchell<\/p>/);
  assert.match(preview.headers.get('content-security-policy'), /sandbox/);
});

test('PC reports turn into a status', async () => {
  const { hash } = (await agent('GET', '/agent/signature?email=sarah@example.com')).data;
  const report = (computer, account) => agent('POST', '/agent/checkin', { computer, user: 'sarah', accounts: [{ email: 'sarah@example.com', status: 'ok', hash, ...account }] });
  await report('PC-1', {});
  await report('PC-2', { hash: 'old' });
  await report('PC-3', { restart_needed: true });
  await report('PC-4', { status: 'error' });
  await report('PC-5', { email: 'stranger@example.com', status: 'not_listed', hash: '' });
  await report('PC-6', {});
  db.prepare("UPDATE pcs SET last_seen = 0 WHERE computer = 'PC-6'").run();
  const states = (await call('GET', '/api/pcs')).data.map(({ state }) => state);
  assert.deepEqual(states, ['ok', 'waiting', 'restart', 'error', 'not_listed', 'quiet']);
  assert.equal((await agent('POST', '/agent/checkin', { computer: 'X' }, 'wrong')).status, 401);
});

test('bad requests get an answer and do not stop the server', async () => {
  assert.equal((await call('POST', '/api/staff', '{broken')).status, 400);
  assert.equal((await call('POST', '/api/staff', 'null')).status, 400);
  assert.equal((await call('GET', '/api/nothing')).status, 404);
  assert.equal((await call('GET', '/api/status')).status, 200);
});

test('changing the password ends other sessions, signing out ends this one', async () => {
  const other = cookie;
  assert.equal((await call('POST', '/api/password', { current: 'wrong', password: 'another long password' })).status, 403);
  const changed = await call('POST', '/api/password', { current: PASSWORD, password: 'another long password' });
  keepCookie(changed);
  assert.equal((await call('GET', '/api/staff')).status, 200);
  assert.equal((await call('GET', '/api/staff', null, { signedIn: false, headers: { cookie: other } })).status, 401);
  assert.equal((await call('POST', '/api/logout', {})).status, 200);
  assert.equal((await call('GET', '/api/staff')).status, 401);
});

test('ten wrong passwords lock sign-in for a while', async () => {
  const login = (password) => call('POST', '/api/login', { email: 'admin@example.com', password }, { signedIn: false });
  assert.equal((await login('another long password')).status, 200);
  const tries = await Promise.all(Array.from({ length: 14 }, () => login('guess')));
  assert.equal(tries.filter(({ status }) => status === 401).length, 10);
  assert.equal((await login('another long password')).status, 429);
});
