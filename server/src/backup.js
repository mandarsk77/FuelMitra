// Consistent online backup of the SQLite database (safe while the server is running).
//   npm run backup -w server                 → <db folder>/backups/fuelmitra-YYYYMMDD-HHMMSS.db
//   npm run backup -w server -- /some/dir     → into that folder
// Keeps the newest BACKUP_KEEP files (default 7) in the target folder.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DB_PATH } from './db.js';

const dir = path.resolve(process.argv[2] || path.join(path.dirname(DB_PATH), 'backups'));
const keep = Number(process.env.BACKUP_KEEP) || 7;
if (!fs.existsSync(DB_PATH)) {
  console.error(`No database at ${DB_PATH}`);
  process.exit(1);
}
fs.mkdirSync(dir, { recursive: true });

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const target = path.join(dir, `fuelmitra-${stamp}.db`);
const db = new DatabaseSync(DB_PATH);
// VACUUM INTO writes a compact, transactionally consistent copy.
db.prepare('VACUUM INTO ?').run(target);
db.close();
console.log(`Backup written: ${target} (${(fs.statSync(target).size / 1024).toFixed(0)} KB)`);

const old = fs.readdirSync(dir).filter((f) => /^fuelmitra-\d{8}-\d{6}\.db$/.test(f)).sort().reverse().slice(keep);
for (const f of old) fs.rmSync(path.join(dir, f));
if (old.length) console.log(`Removed ${old.length} old backup(s); keeping ${keep}`);
