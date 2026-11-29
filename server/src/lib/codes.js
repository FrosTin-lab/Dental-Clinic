import { config } from '../config.js';
import { todayStr } from '../domain/time.js';

/**
 * 业务单号：A20261116-0001 / B20261116-0001 / P20261116-0001
 * 必须在事务内调用，或接受单连接串行带来的竞争可忽略。
 */
export function nextCode(db, prefix, date = todayStr(config.timezone)) {
  const compact = date.replaceAll('-', '');
  const row = db
    .prepare(
      `INSERT INTO code_seq (prefix, date, n) VALUES (?, ?, 1)
       ON CONFLICT (prefix, date) DO UPDATE SET n = code_seq.n + 1
       RETURNING n`,
    )
    .get(prefix, compact);
  const n = Number(row?.n || 1);
  return `${prefix}${compact}-${String(n).padStart(4, '0')}`;
}
