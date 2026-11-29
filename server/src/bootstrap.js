import { config } from './config.js';
import { applySchema, isEmptyDatabase } from './db.js';
import { seedDatabase } from '../db/seed.js';

export function bootstrapDatabase({ forceSeed = false } = {}) {
  applySchema();
  if ((forceSeed || config.seedOnEmpty) && isEmptyDatabase()) {
    const result = seedDatabase({ reset: false });
    console.log('[bootstrap] 空库已写入演示数据：', result);
    return result;
  }
  return null;
}
