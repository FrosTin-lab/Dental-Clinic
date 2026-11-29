import fs from 'node:fs';
import path from 'node:path';
import { config } from '../src/config.js';
import { getDb } from '../src/db.js';

const stamp = process.argv[2] || new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = path.join(path.dirname(config.dbPath), 'backups');
fs.mkdirSync(backupDir, { recursive: true });
const target = path.join(backupDir, `app-${stamp}.db`);

getDb().exec(`VACUUM INTO '${target.replaceAll("'", "''")}'`);
console.log(`[backup] SQLite 已备份到 ${target}`);
