import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { config } from './config.js';
import { notFoundHandler, errorHandler } from './middleware/error.js';
import authRouter from './routes/auth.js';
import publicRouter from './routes/public.js';
import homeRouter from './routes/home.js';
import appointmentsRouter from './routes/appointments.js';
import patientsRouter from './routes/patients.js';
import visitsRouter from './routes/visits.js';
import plansRouter from './routes/plans.js';
import billsRouter from './routes/bills.js';
import scheduleRouter from './routes/schedule.js';
import staffRouter from './routes/staff.js';
import dashboardRouter from './routes/dashboard.js';
import notificationsRouter from './routes/notifications.js';
import uploadRouter from './routes/upload.js';
import adminSettingsRouter from './routes/adminSettings.js';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(cors({ origin: config.corsOrigin }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false }));

app.use((req, res, next) => {
  req.startedAt = Date.now();
  res.on('finish', () => {
    if (!config.isProd) {
      console.log(`[api] ${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - req.startedAt}ms`);
    }
  });
  next();
});

app.get('/api/health', (req, res) => {
  res.json({ code: 0, data: { ok: true, time: new Date().toISOString(), db: 'sqlite', tz: config.timezone } });
});

app.get('/about', (req, res) => {
  res.type('html').send(`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>牙牙-FT API</title>
<style>body{font-family:system-ui,-apple-system,"Microsoft YaHei",sans-serif;background:#f5f8f8;color:#1a2b33;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center}
.card{background:#fff;border-radius:20px;padding:40px 44px;box-shadow:0 16px 40px rgba(15,163,163,.12);max-width:560px}
h1{font-size:24px;margin:0 0 10px}p{color:#5b6b70;line-height:1.8;margin:6px 0}.tag{display:inline-block;background:#e6f7f7;color:#0f8c8c;border-radius:999px;padding:4px 12px;font-size:12px;margin-bottom:16px}</style></head>
<body><div class="card"><span class="tag">服务运行中</span><h1>牙牙-FT · 口腔预约管理</h1>
<p>这是小程序的后端 API 服务，不是网页版系统。</p>
<p>健康检查：<code>/api/health</code></p>
<p>小程序端请在微信开发者工具中打开本仓库根目录。</p></div></body></html>`);
});

app.use('/uploads', express.static(config.uploadDir, { maxAge: '7d', index: false }));
app.use('/api/auth', authRouter);
app.use('/api/public', publicRouter);
app.use('/api/home', homeRouter);
app.use('/api/appointments', appointmentsRouter);
app.use('/api/patients', patientsRouter);
app.use('/api/visits', visitsRouter);
app.use('/api/plans', plansRouter);
app.use('/api/bills', billsRouter);
app.use('/api/schedule', scheduleRouter);
app.use('/api/staff', staffRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/uploads', uploadRouter);
app.use('/api/admin', adminSettingsRouter);

// 网页版（H5）：与小程序共用同一套接口，挂在根路径
app.use(express.static(path.join(config.serverRoot, 'public'), { maxAge: '1h', index: 'index.html' }));

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
