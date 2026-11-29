import { config } from './config.js';
import { bootstrapDatabase } from './bootstrap.js';
import { closeDb } from './db.js';
import app from './app.js';
import { startReminderJob } from './reminder.js';

bootstrapDatabase();

const server = app.listen(config.port, () => {
  console.log('');
  console.log('  牙牙-FT · 后端已启动');
  console.log(`  本机:   http://127.0.0.1:${config.port}`);
  console.log(`  健康:   http://127.0.0.1:${config.port}/api/health`);
  console.log(`  数据库: ${config.dbPath}`);
  console.log(`  时区:   ${config.timezone}`);
  console.log('');
});

const reminderTimer = startReminderJob();

function shutdown(signal) {
  console.log(`\n[server] 收到 ${signal}，正在关闭...`);
  clearInterval(reminderTimer);
  server.close(() => {
    closeDb();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
