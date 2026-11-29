import path from 'node:path';
import fs from 'node:fs';
import dotenv from 'dotenv';

const serverRoot = path.resolve(import.meta.dirname, '..');

for (const file of [path.join(serverRoot, '.env'), path.join(serverRoot, '.env.local')]) {
  if (fs.existsSync(file)) dotenv.config({ path: file, override: false });
}

function resolveFromRoot(value, fallback) {
  const p = value && value.trim() ? value.trim() : fallback;
  return path.isAbsolute(p) ? p : path.resolve(serverRoot, p);
}

export const config = {
  serverRoot,
  port: Number(process.env.PORT || 3000),
  dbPath: resolveFromRoot(process.env.DB_PATH, './data/app.db'),
  uploadDir: resolveFromRoot(process.env.UPLOAD_DIR, './uploads'),
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-do-not-use-in-production',
  jwtExpires: process.env.JWT_EXPIRES || '7d',
  timezone: process.env.CLINIC_TZ || 'Asia/Shanghai',
  seedOnEmpty: String(process.env.SEED_ON_EMPTY || 'true') !== 'false',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB || 5),
  isProd: process.env.NODE_ENV === 'production',
};

export function ensureRuntimeDirs() {
  fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  fs.mkdirSync(config.uploadDir, { recursive: true });
  fs.mkdirSync(path.join(path.dirname(config.dbPath), 'backups'), { recursive: true });
}

if (!process.env.JWT_SECRET && config.isProd) {
  console.warn('[config] 警告：生产环境未设置 JWT_SECRET，正在使用开发默认值。');
}
