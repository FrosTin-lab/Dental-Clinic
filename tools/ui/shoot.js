/**
 * 小程序界面截图脚本（仅开发期使用，不参与上传打包）
 * 用法：node shoot.js [--out ../../docs/ui/shot] [--only login,home]
 * 依赖：npm i miniprogram-automator（见 tools/ui）
 */
const path = require('path');
const fs = require('fs');
const automator = require('miniprogram-automator');

const ROOT = path.resolve(__dirname, '../..');
const CLI = 'D:\\wechatcode\\微信web开发者工具\\cli.bat';
const API = 'http://127.0.0.1:3000';
const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const OUT = path.resolve(__dirname, argOf('out', '../../docs/ui/shot'));
const ONLY = argOf('only', '').split(',').map((s) => s.trim()).filter(Boolean);
const PORT = Number(argOf('port', '9421'));

fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const withTimeout = (promise, label, ms = 25000) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error(`TIMEOUT ${label}`)), ms)),
]);
let miniProgram;
let index = 0;

async function api(token, url) {
  const res = await fetch(`${API}${url}`, { headers: { Authorization: `Bearer ${token}` } });
  const body = await res.json();
  if (body.code !== 0) throw new Error(`api ${url} failed: ${body.message}`);
  return body.data;
}

async function setSession(account, password = '123456') {
  const res = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account, password }),
  });
  const body = await res.json();
  if (body.code !== 0) throw new Error(`login ${account} failed`);
  const { token, user } = body.data;
  await miniProgram.evaluate(
    `function(){ wx.setStorageSync('api_base_url', ${JSON.stringify(API)}); wx.setStorageSync('token', ${JSON.stringify(token)}); wx.setStorageSync('user', ${JSON.stringify(user)}); return true; }`,
  );
  return { token, user };
}

async function clearSession() {
  await miniProgram.evaluate(
    `function(){ wx.setStorageSync('api_base_url', ${JSON.stringify(API)}); wx.removeStorageSync('token'); wx.removeStorageSync('user'); return true; }`,
  );
}

async function shot(name, opts = {}) {
  if (ONLY.length && !ONLY.some((k) => name.startsWith(k))) return;
  await sleep(opts.wait || 400);
  index += 1;
  const file = path.join(OUT, `${String(index).padStart(2, '0')}-${name}.png`);
  try {
    await withTimeout(miniProgram.screenshot({ path: file }), `screenshot ${name}`, 25000);
    console.log(`shot ${file}`);
  } catch (error) {
    console.log(`screenshot FAILED (${name}): ${error.message}`);
  }
}

async function visit(name, url, opts = {}) {
  await miniProgram.evaluate(`function(){ wx.reLaunch({ url: ${JSON.stringify(url)} }); return 1; }`);
  await sleep(opts.wait || 1500);
  await shot(name, opts);
}

async function firstId(token, url, pick) {
  try {
    const data = await api(token, url);
    const list = data.list || [];
    const item = pick ? list.find(pick) : list[0];
    return item;
  } catch (error) {
    console.log(`api skip ${url}: ${error.message}`);
    return null;
  }
}

async function main() {
  try {
    miniProgram = await automator.connect({ wsEndpoint: `ws://127.0.0.1:${PORT}` });
  } catch (error) {
    console.log('connecting failed, starting devtools via cli...');
    require('child_process').exec(`"${CLI}" auto --project "${ROOT}" --auto-port ${PORT}`, { cwd: ROOT }, () => {});
    await sleep(20000);
    miniProgram = await automator.connect({ wsEndpoint: `ws://127.0.0.1:${PORT}` });
  }
  console.log('devtools connected');

  // ---------- 登录页 ----------
  await clearSession();
  await visit('login', '/pages/login/login', { wait: 1400 });

  // ---------- 患者 ----------
  const patient = await setSession('patient01');
  await visit('patient-home', '/pages/home/home');
  await visit('patient-booking', '/pages/booking/create', { wait: 2200 });
  await visit('patient-appointments', '/pages/appointment/list');
  await visit('patient-records', '/pages/record/list');
  await visit('patient-plans', '/pages/plan/list');
  await visit('patient-bills', '/pages/bill/list');
  await visit('patient-profile', '/pages/profile/profile');

  const appt = await firstId(patient.token, '/api/appointments?page=1&pageSize=1');
  if (appt) await visit('patient-appointment-detail', `/pages/appointment/detail?id=${appt.id}`, { wait: 1800 });
  const visitRow = await firstId(patient.token, '/api/visits?page=1&pageSize=1');
  if (visitRow) await visit('patient-record-detail', `/pages/record/detail?id=${visitRow.id}`, { wait: 1800 });
  const plan = await firstId(patient.token, '/api/plans?page=1&pageSize=1');
  if (plan) await visit('patient-plan-detail', `/pages/plan/detail?id=${plan.id}`, { wait: 1800 });
  const bill = await firstId(patient.token, '/api/bills?page=1&pageSize=1');
  if (bill) await visit('patient-bill-detail', `/pages/bill/detail?id=${bill.id}`, { wait: 1800 });
  const doctor = await firstId(patient.token, '/api/public/doctors');
  if (doctor) await visit('patient-doctor-detail', `/pages/doctor/detail?id=${doctor.id}`, { wait: 1800 });
  await visit('patient-store-detail', '/pages/store/detail?id=1', { wait: 1800 });

  // ---------- 前台 ----------
  const front = await setSession('front01');
  await visit('front-home', '/pages/home/home');
  await visit('front-queue', '/pages/front/queue');
  await visit('front-patients', '/pages/patient/list');
  await visit('front-bill-create', '/pages/front/bill-create', { wait: 2000 });
  await visit('front-roster', '/pages/front/roster');
  const patientRow = await firstId(front.token, '/api/patients?page=1&pageSize=1');
  if (patientRow) {
    await visit('front-patient-detail', `/pages/patient/detail?id=${patientRow.id}`, { wait: 1800 });
    await visit('front-patient-form', `/pages/patient/form?id=${patientRow.id}`, { wait: 1500 });
  }

  // ---------- 牙医 ----------
  const doctorUser = await setSession('doctor01');
  await visit('doctor-home', '/pages/home/home');
  await visit('doctor-schedule', '/pages/doc/schedule');
  await visit('doctor-request', '/pages/doc/request');
  await visit('doctor-patients', '/pages/patient/list');
  const docAppt = await firstId(doctorUser.token, '/api/appointments?page=1&pageSize=20', (item) => item.visit_id);
  if (docAppt) await visit('doctor-visit', `/pages/doc/visit?id=${docAppt.visit_id}`, { wait: 2200 });
  const docVisit = await firstId(doctorUser.token, '/api/visits?page=1&pageSize=1');
  if (docVisit && !docAppt) await visit('doctor-visit', `/pages/doc/visit?id=${docVisit.id}`, { wait: 2200 });
  const docPatient = await firstId(doctorUser.token, '/api/patients?page=1&pageSize=1');
  if (docPatient) await visit('doctor-plan-form', `/pages/doc/plan-form?patientId=${docPatient.id}`, { wait: 2000 });

  // ---------- 管理者 ----------
  const admin = await setSession('admin');
  await visit('admin-home', '/pages/home/home');
  await visit('admin-dashboard', '/pages/admin/dashboard', { wait: 1800 });
  await visit('admin-finance', '/pages/admin/finance', { wait: 1800 });
  await visit('admin-roster', '/pages/admin/roster', { wait: 1800 });
  await visit('admin-requests', '/pages/admin/requests');
  await visit('admin-template', '/pages/admin/template', { wait: 1800 });
  await visit('admin-staff', '/pages/admin/staff');
  await visit('admin-settings', '/pages/admin/settings', { wait: 1800 });

  // ---------- 消息 ----------
  await visit('messages', '/pages/messages/messages');

  await miniProgram.disconnect();
  console.log('done');
  process.exit(0);
}

main().catch(async (err) => {
  console.error('FAILED', err);
  try {
    if (miniProgram) await miniProgram.disconnect();
  } catch (e) {}
  process.exit(1);
});
