// SigHerd server. Settings come from environment variables; see README.md.
import { randomBytes } from 'node:crypto';
import { createApp } from './app.js';
import { openDatabase } from './db.js';

const port = Number(process.env.PORT) || 8080;
const publicUrl = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const db = openDatabase(process.env.DATA_DIR || './data');
const setupCode = randomBytes(6).toString('hex');

const server = createApp({ db, setupCode, publicUrl, trustProxy: process.env.TRUST_PROXY === '1' });
server.listen(port, () => {
  console.log(`SigHerd is running on ${publicUrl || `http://localhost:${port}`}`);
  if (!db.prepare('SELECT 1 FROM admins LIMIT 1').get()) console.log(`First start: open that address and enter this setup code: ${setupCode}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => { db.close(); process.exit(0); });
    server.closeAllConnections();
  });
}
