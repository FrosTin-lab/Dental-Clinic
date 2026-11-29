import { ensureRuntimeDirs } from '../src/config.js';
import { applySchema, closeDb, isEmptyDatabase } from '../src/db.js';
import { seedDatabase } from './seed.js';

ensureRuntimeDirs();
applySchema();

const reset = process.argv.includes('--reset');
if (!reset && !isEmptyDatabase()) {
  console.log('[seed] 数据库已有数据，跳过。需要重建请执行：npm run reset');
  closeDb();
  process.exit(0);
}

const result = seedDatabase({ reset });
console.log('[seed] 演示数据生成完成：', result);
closeDb();
