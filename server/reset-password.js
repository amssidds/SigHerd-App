// Forgot the admin password? Run this on the server: npm run reset-password
import { hashPassword, randomToken } from './auth.js';
import { openDatabase } from './db.js';

const db = openDatabase(process.env.DATA_DIR || './data');
const admin = db.prepare('SELECT * FROM admins ORDER BY id LIMIT 1').get();
if (!admin) {
  console.log('There is no admin yet. Start the server and open it in a browser to set it up.');
} else {
  const password = randomToken().slice(0, 20);
  db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(await hashPassword(password), admin.id);
  db.prepare('DELETE FROM sessions WHERE admin_id = ?').run(admin.id);
  console.log(`Email:        ${admin.email}\nNew password: ${password}\nChange it on the Settings page after you sign in.`);
}
db.close();
