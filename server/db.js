import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { STARTER_DESIGN } from './signatures.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS designs (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, html TEXT NOT NULL, is_default INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS staff (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  mobile TEXT NOT NULL DEFAULT '',
  design_id INTEGER REFERENCES designs(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS banners (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  image_url TEXT NOT NULL,
  link_url TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pcs (
  computer TEXT NOT NULL,
  email TEXT NOT NULL,
  windows_user TEXT NOT NULL,
  status TEXT NOT NULL,
  hash TEXT NOT NULL,
  restart_needed INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  PRIMARY KEY (computer, email)
);
`;

export function openDatabase(dataDir) {
  if (dataDir) mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(dataDir ? join(dataDir, 'sigherd.db') : ':memory:');
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  if (!db.prepare('SELECT 1 FROM designs LIMIT 1').get()) {
    db.prepare('INSERT INTO designs (name, html, is_default) VALUES (?, ?, 1)').run('Standard', STARTER_DESIGN);
  }
  return db;
}

export function getSettings(db) {
  return Object.fromEntries(db.prepare('SELECT key, value FROM settings').all().map(({ key, value }) => [key, value]));
}

export function setSetting(db, key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}
