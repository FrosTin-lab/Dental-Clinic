import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config, ensureRuntimeDirs } from './config.js';

const schemaPath = path.resolve(import.meta.dirname, '../db/schema.sql');
let db = null;

export function openDb(file = config.dbPath) {
  if (db) return db;
  ensureRuntimeDirs();
  db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA synchronous = NORMAL;');
  return db;
}

export function getDb() {
  return db || openDb();
}

export function closeDb() {
  if (db) {
    try { db.close(); } catch { /* ignore */ }
    db = null;
  }
}

export function applySchema() {
  const sql = fs.readFileSync(schemaPath, 'utf8');
  getDb().exec(sql);
}

export function one(sql, ...params) {
  return getDb().prepare(sql).get(...params) ?? null;
}

export function all(sql, ...params) {
  return getDb().prepare(sql).all(...params);
}

export function run(sql, ...params) {
  return getDb().prepare(sql).run(...params);
}

export function exec(sql) {
  getDb().exec(sql);
}

export function transaction(fn) {
  const d = getDb();
  d.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(d);
    d.exec('COMMIT');
    return result;
  } catch (error) {
    try { d.exec('ROLLBACK'); } catch { /* ignore */ }
    throw error;
  }
}

export function isEmptyDatabase() {
  const row = one("SELECT name FROM sqlite_master WHERE type='table' AND name='users'");
  if (!row) return true;
  return Number(one('SELECT COUNT(*) AS c FROM users').c) === 0;
}

export function tableNames() {
  return all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").map((r) => r.name);
}

export function clearAllData() {
  const tables = tableNames().filter((t) => t !== 'settings');
  exec('PRAGMA foreign_keys = OFF;');
  try {
    for (const table of tables) {
      exec(`DELETE FROM "${table}";`);
    }
    exec("DELETE FROM sqlite_sequence;");
  } finally {
    exec('PRAGMA foreign_keys = ON;');
  }
}
