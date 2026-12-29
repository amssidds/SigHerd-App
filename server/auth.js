// Admin sign-in: scrypt passwords, random session tokens stored only as hashes, and a limit on wrong guesses.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const SESSION_MS = 12 * 60 * 60 * 1000;
const GUESS_WINDOW_MS = 15 * 60 * 1000;
const MAX_GUESSES = 10;
export const MIN_PASSWORD = 12;

export const sha256 = (text) => createHash('sha256').update(text).digest('hex');
export const randomToken = () => randomBytes(32).toString('base64url');

export function sameSecret(given, expectedHash) {
  return timingSafeEqual(Buffer.from(sha256(given)), Buffer.from(expectedHash));
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 32, COST);
  return `${salt.toString('base64')}:${key.toString('base64')}`;
}

async function passwordMatches(password, stored) {
  const [salt, key] = stored.split(':').map((part) => Buffer.from(part, 'base64'));
  return timingSafeEqual(await scryptAsync(password, salt, 32, COST), key);
}

// Checked when the email is unknown, so a wrong email takes as long as a wrong password.
const decoy = await hashPassword(randomToken());

export async function checkPassword(db, email, password) {
  const admin = db.prepare('SELECT * FROM admins WHERE email = ?').get(email);
  const ok = await passwordMatches(password, admin?.password_hash || decoy);
  return ok && admin ? admin : null;
}

export function startSession(db, adminId) {
  const token = randomToken();
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  db.prepare('INSERT INTO sessions (token_hash, admin_id, expires_at) VALUES (?, ?, ?)').run(sha256(token), adminId, Date.now() + SESSION_MS);
  return token;
}

export function adminFromToken(db, token) {
  if (!token) return null;
  return db.prepare(`SELECT admins.id, admins.email FROM sessions JOIN admins ON admins.id = sessions.admin_id
    WHERE token_hash = ? AND expires_at > ?`).get(sha256(token), Date.now()) || null;
}

export function sessionCookie(token, secure) {
  const age = token ? SESSION_MS / 1000 : 0;
  return `sigherd=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? '; Secure' : ''}`;
}

export class GuessLimiter {
  #attempts = new Map();

  blocked(key) {
    const entry = this.#attempts.get(key);
    if (entry && entry.until < Date.now()) this.#attempts.delete(key);
    return (this.#attempts.get(key)?.count || 0) >= MAX_GUESSES;
  }

  wrong(key) {
    if (this.#attempts.size > 10_000) this.#attempts.clear();
    const entry = this.#attempts.get(key) || { count: 0, until: Date.now() + GUESS_WINDOW_MS };
    entry.count++;
    this.#attempts.set(key, entry);
  }

  clear(key) {
    this.#attempts.delete(key);
  }
}
