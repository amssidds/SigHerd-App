// The web portal's API and the two calls the Windows agent makes.
import { randomBytes } from 'node:crypto';
import { checkPassword, hashPassword, MIN_PASSWORD, sameSecret, sessionCookie, sha256, startSession } from './auth.js';
import { parseCsv, toCsv } from './csv.js';
import { getSettings, setSetting } from './db.js';
import { currentBanner, render, signatureFor } from './signatures.js';
import * as valid from './validate.js';

const { BadRequest } = valid;
const STAFF_FIELDS = ['email', 'name', 'title', 'phone', 'mobile'];
const QUIET_MS = 7 * 24 * 60 * 60 * 1000;
const PC_KEEP_MS = 90 * 24 * 60 * 60 * 1000;

const ok = (body = { ok: true }) => ({ status: 200, body });
const fail = (status, error) => ({ status, body: { error } });

function newPassword(value) {
  const password = String(value ?? '');
  if (password.length < MIN_PASSWORD) throw new BadRequest(`Use a password of at least ${MIN_PASSWORD} characters.`);
  if (password.length > 200) throw new BadRequest('That password is too long.');
  return password;
}

function unique(action, message) {
  try {
    return action();
  } catch (error) {
    if (/UNIQUE constraint/.test(error.message)) throw new BadRequest(message);
    throw error;
  }
}

// ---- Setup and sign-in ----

const needsSetup = (db) => !db.prepare('SELECT 1 FROM admins LIMIT 1').get();

function status({ db, admin }) {
  return ok({ setup: needsSetup(db), email: admin?.email || null });
}

async function setup({ db, body, setupCode, secure }) {
  if (!needsSetup(db)) return fail(409, 'Setup is already done. Please sign in.');
  if (!sameSecret(String(body.code ?? '').trim(), sha256(setupCode))) return fail(403, 'That setup code is not right. It is printed in the server log.');
  const email = valid.email(body.email);
  const hash = await hashPassword(newPassword(body.password));
  if (!needsSetup(db)) return fail(409, 'Setup is already done. Please sign in.');
  const { lastInsertRowid } = db.prepare('INSERT INTO admins (email, password_hash) VALUES (?, ?)').run(email, hash);
  return { ...ok(), headers: { 'Set-Cookie': sessionCookie(startSession(db, lastInsertRowid), secure) } };
}

async function login({ db, body, ip, limiter, secure }) {
  if (limiter.blocked(ip)) return fail(429, 'Too many wrong tries. Please wait 15 minutes.');
  limiter.wrong(ip); // counted first, so parallel guesses cannot slip past the limit
  const admin = await checkPassword(db, String(body.email ?? '').trim().toLowerCase(), String(body.password ?? '').slice(0, 200));
  if (!admin) return fail(401, 'Wrong email or password.');
  limiter.clear(ip);
  return { ...ok(), headers: { 'Set-Cookie': sessionCookie(startSession(db, admin.id), secure) } };
}

function logout({ db, token, secure }) {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  return { ...ok(), headers: { 'Set-Cookie': sessionCookie('', secure) } };
}

async function changePassword({ db, admin, body, ip, limiter, secure }) {
  if (limiter.blocked(ip)) return fail(429, 'Too many wrong tries. Please wait 15 minutes.');
  if (!(await checkPassword(db, admin.email, String(body.current ?? '').slice(0, 200)))) {
    limiter.wrong(ip);
    return fail(403, 'Your current password is not right.');
  }
  const hash = await hashPassword(newPassword(body.password));
  db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(hash, admin.id);
  db.prepare('DELETE FROM sessions WHERE admin_id = ?').run(admin.id);
  return { ...ok(), headers: { 'Set-Cookie': sessionCookie(startSession(db, admin.id), secure) } };
}

// ---- Settings ----

function readSettings({ db }) {
  const { agent_key_hash, ...settings } = getSettings(db);
  return ok({ ...settings, has_agent_key: Boolean(agent_key_hash) });
}

function saveSettings({ db, body }) {
  const width = Number(body.logo_width) || 200;
  if (width < 20 || width > 600) throw new BadRequest('The logo width must be between 20 and 600.');
  const settings = {
    company: valid.text(body.company, 'Company name'),
    website: valid.url(body.website, 'Website'),
    phone: valid.text(body.phone, 'Phone', { max: 60 }),
    logo: valid.url(body.logo, 'Logo address'),
    logo_width: String(Math.round(width)),
  };
  for (const [key, value] of Object.entries(settings)) setSetting(db, key, value);
  return ok();
}

// The key is shown once. Only its hash is kept.
function newAgentKey({ db }) {
  const key = randomBytes(32).toString('hex');
  setSetting(db, 'agent_key_hash', sha256(key));
  return ok({ key });
}

// ---- Staff ----

const listStaff = ({ db }) => ok(db.prepare('SELECT * FROM staff ORDER BY name COLLATE NOCASE').all());

function addPerson({ db, body }) {
  const p = valid.person(db, body);
  unique(() => db.prepare('INSERT INTO staff (email, name, title, phone, mobile, design_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(p.email, p.name, p.title, p.phone, p.mobile, p.design_id), `${p.email} is already on the list.`);
  return ok();
}

function savePerson({ db, body, id }) {
  const p = valid.person(db, body);
  const { changes } = unique(() => db.prepare('UPDATE staff SET email = ?, name = ?, title = ?, phone = ?, mobile = ?, design_id = ? WHERE id = ?')
    .run(p.email, p.name, p.title, p.phone, p.mobile, p.design_id, id), `${p.email} is already on the list.`);
  return changes ? ok() : fail(404, 'Not found.');
}

function importStaff({ db, body }) {
  const rows = parseCsv(String(body.csv ?? ''));
  if (!rows.length) throw new BadRequest('The file has no rows.');
  for (const field of ['email', 'name']) {
    if (!(field in rows[0])) throw new BadRequest(`The first line must name the columns, including "${field}".`);
  }
  const people = rows.map((row, i) => {
    try {
      return valid.person(db, row);
    } catch (error) {
      if (error instanceof BadRequest) throw new BadRequest(`Row ${i + 2}: ${error.message}`);
      throw error;
    }
  });
  // Columns missing from the file keep their current values for people already on the list.
  const given = STAFF_FIELDS.filter((field) => field !== 'email' && field in rows[0]);
  const save = db.prepare(`INSERT INTO staff (email, ${given.join(', ')}) VALUES (?${', ?'.repeat(given.length)})
    ON CONFLICT(email) DO UPDATE SET ${given.map((field) => `${field} = excluded.${field}`).join(', ')}`);
  db.exec('BEGIN');
  try {
    for (const p of people) save.run(p.email, ...given.map((field) => p[field]));
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return ok({ count: people.length });
}

function exportStaff({ db }) {
  return {
    status: 200,
    text: toCsv(STAFF_FIELDS, db.prepare('SELECT * FROM staff ORDER BY email').all()),
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="staff.csv"' },
  };
}

// ---- Designs and banners ----

const listDesigns = ({ db }) => ok(db.prepare('SELECT * FROM designs ORDER BY is_default DESC, name').all());

function addDesign({ db, body }) {
  const d = valid.design(body);
  const { lastInsertRowid } = unique(() => db.prepare('INSERT INTO designs (name, html) VALUES (?, ?)').run(d.name, d.html), 'A design with that name exists already.');
  return ok({ id: Number(lastInsertRowid) });
}

function saveDesign({ db, body, id }) {
  const d = valid.design(body);
  const { changes } = unique(() => db.prepare('UPDATE designs SET name = ?, html = ? WHERE id = ?').run(d.name, d.html, id), 'A design with that name exists already.');
  return changes ? ok() : fail(404, 'Not found.');
}

function makeDefault({ db, id }) {
  if (!db.prepare('SELECT 1 FROM designs WHERE id = ?').get(id)) return fail(404, 'Not found.');
  db.prepare('UPDATE designs SET is_default = (id = ?)').run(id);
  return ok();
}

function deleteDesign({ db, id }) {
  const row = db.prepare('SELECT is_default FROM designs WHERE id = ?').get(id);
  if (!row) return fail(404, 'Not found.');
  if (row.is_default) throw new BadRequest('Make another design the default first.');
  db.prepare('DELETE FROM designs WHERE id = ?').run(id);
  return ok();
}

// Shown inside a sandboxed frame on the Design page.
function preview({ db, body }) {
  const sample = { email: 'sarah@example.com', name: 'Sarah Mitchell', title: 'Operations Manager', phone: '', mobile: '' };
  const person = db.prepare('SELECT * FROM staff WHERE id = ?').get(Number(body.person) || 0) || sample;
  const { html } = render(String(body.html ?? '').slice(0, 50_000), person, getSettings(db), currentBanner(db));
  return {
    status: 200,
    text: `<!doctype html><meta charset="utf-8"><title>Preview</title><body style="margin:20px;background:#fff">${html}</body>`,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; img-src https: http: data:; style-src 'unsafe-inline'; frame-ancestors 'self'; sandbox",
      'X-Frame-Options': 'SAMEORIGIN',
    },
  };
}

const listBanners = ({ db }) => ok(db.prepare('SELECT * FROM banners ORDER BY start_date DESC, id DESC').all()
  .map((banner) => ({ ...banner, showing: currentBanner(db)?.id === banner.id })));

function addBanner({ db, body }) {
  const b = valid.banner(body);
  db.prepare('INSERT INTO banners (name, image_url, link_url, start_date, end_date) VALUES (?, ?, ?, ?, ?)').run(b.name, b.image_url, b.link_url, b.start_date, b.end_date);
  return ok();
}

function saveBanner({ db, body, id }) {
  const b = valid.banner(body);
  const { changes } = db.prepare('UPDATE banners SET name = ?, image_url = ?, link_url = ?, start_date = ?, end_date = ? WHERE id = ?')
    .run(b.name, b.image_url, b.link_url, b.start_date, b.end_date, id);
  return changes ? ok() : fail(404, 'Not found.');
}

const deleteFrom = (table) => ({ db, id }) =>
  (db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id).changes ? ok() : fail(404, 'Not found.'));

// ---- PCs ----

function stateOf(pc, wantedHash) {
  if (pc.last_seen < Date.now() - QUIET_MS) return 'quiet';
  if (!wantedHash || pc.status === 'not_listed') return 'not_listed';
  if (pc.status === 'error') return 'error';
  if (pc.hash !== wantedHash) return 'waiting';
  return pc.restart_needed ? 'restart' : 'ok';
}

function listPcs({ db }) {
  const settings = getSettings(db);
  const hashes = new Map();
  const wanted = (email) => {
    if (!hashes.has(email)) hashes.set(email, signatureFor(db, settings, email)?.hash);
    return hashes.get(email);
  };
  return ok(db.prepare('SELECT * FROM pcs ORDER BY computer, email').all()
    .map((pc) => ({ computer: pc.computer, email: pc.email, windows_user: pc.windows_user, last_seen: pc.last_seen, state: stateOf(pc, wanted(pc.email)) })));
}

// ---- Windows agent ----

function agentAllowed({ db, bearer }) {
  const { agent_key_hash } = getSettings(db);
  return Boolean(agent_key_hash && bearer && sameSecret(bearer, agent_key_hash));
}

function agentSignature(ctx) {
  if (!agentAllowed(ctx)) return fail(401, 'Wrong agent key.');
  const signature = signatureFor(ctx.db, getSettings(ctx.db), (ctx.query.get('email') || '').toLowerCase());
  return signature ? ok(signature) : fail(404, 'Not on the staff list.');
}

function agentCheckin(ctx) {
  if (!agentAllowed(ctx)) return fail(401, 'Wrong agent key.');
  const { db, body } = ctx;
  const computer = valid.text(body.computer, 'Computer', { max: 64, required: true });
  const user = valid.text(body.user, 'User', { max: 104 });
  const accounts = Array.isArray(body.accounts) ? body.accounts.slice(0, 50) : [];
  const save = db.prepare(`INSERT INTO pcs (computer, email, windows_user, status, hash, restart_needed, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(computer, email) DO UPDATE SET windows_user = excluded.windows_user, status = excluded.status,
      hash = excluded.hash, restart_needed = excluded.restart_needed, last_seen = excluded.last_seen`);
  for (const account of accounts) {
    const state = ['ok', 'error', 'not_listed'].includes(account?.status) ? account.status : 'error';
    save.run(computer, valid.email(account?.email), user, state, valid.text(account.hash, 'Hash', { max: 64 }), account.restart_needed ? 1 : 0, Date.now());
  }
  db.prepare('DELETE FROM pcs WHERE last_seen < ?').run(Date.now() - PC_KEEP_MS);
  return ok();
}

// "open" routes check their own access; every other route needs a signed-in admin.
export const routes = {
  'GET /api/status': { run: status, open: true },
  'POST /api/setup': { run: setup, open: true },
  'POST /api/login': { run: login, open: true },
  'POST /api/logout': { run: logout },
  'POST /api/password': { run: changePassword },
  'GET /api/settings': { run: readSettings },
  'PUT /api/settings': { run: saveSettings },
  'POST /api/agent-key': { run: newAgentKey },
  'GET /api/staff': { run: listStaff },
  'POST /api/staff': { run: addPerson },
  'PUT /api/staff/:id': { run: savePerson },
  'DELETE /api/staff/:id': { run: deleteFrom('staff') },
  'POST /api/staff-import': { run: importStaff },
  'GET /api/staff-export': { run: exportStaff },
  'GET /api/designs': { run: listDesigns },
  'POST /api/designs': { run: addDesign },
  'PUT /api/designs/:id': { run: saveDesign },
  'DELETE /api/designs/:id': { run: deleteDesign },
  'POST /api/default-design/:id': { run: makeDefault },
  'POST /api/preview': { run: preview },
  'GET /api/banners': { run: listBanners },
  'POST /api/banners': { run: addBanner },
  'PUT /api/banners/:id': { run: saveBanner },
  'DELETE /api/banners/:id': { run: deleteFrom('banners') },
  'GET /api/pcs': { run: listPcs },
  'GET /agent/signature': { run: agentSignature, open: true },
  'POST /agent/checkin': { run: agentCheckin, open: true, agent: true },
};
