/**
 * 页面联调检查：模拟 Page/wx，把真实后端数据灌入每个页面，
 * 检查 onLoad/onShow 是否抛错、核心 data 是否被填充。
 * 需要后端已启动，且演示数据为初始状态。
 */
const BASE = process.env.SMOKE_BASE || 'http://127.0.0.1:3000';

const store = {};
const errors = [];
const results = [];
let capturedPage = null;
let appConfig = { globalData: {}, clearSession() {}, refreshBaseUrl() {} };

const noop = () => {};
global.App = (config) => { appConfig = { ...config, globalData: config.globalData || {} }; };
global.getApp = () => appConfig;
global.Page = (config) => { capturedPage = config; };
global.Component = (config) => { capturedPage = config; };

function wxRequest(options) {
  const method = options.method || 'GET';
  const headers = { ...(options.header || {}) };
  const init = { method, headers };
  if (options.data !== undefined && method !== 'GET') {
    headers['content-type'] = 'application/json';
    init.body = JSON.stringify(options.data);
  }
  fetch(options.url, init)
    .then(async (response) => {
      let data = {};
      try { data = await response.json(); } catch { /* ignore */ }
      if (options.success) options.success({ statusCode: response.status, data });
    })
    .catch((error) => { if (options.fail) options.fail(error); })
    .finally(() => { if (options.complete) options.complete(); });
}

global.wx = new Proxy({
  getStorageSync: (key) => store[key] ?? '',
  setStorageSync: (key, value) => { store[key] = value; },
  removeStorageSync: (key) => { delete store[key]; },
  getSystemInfoSync: () => ({ windowWidth: 375, statusBarHeight: 20, platform: 'devtools' }),
  getWindowInfo: () => ({ windowWidth: 375, statusBarHeight: 20 }),
  request: wxRequest,
  setTabBarBadge: noop,
  removeTabBarBadge: noop,
  stopPullDownRefresh: noop,
  showToast: noop,
  showLoading: noop,
  hideLoading: noop,
  showModal: (options) => { if (options && options.success) options.success({ confirm: false, cancel: true }); },
  showActionSheet: noop,
  navigateTo: noop,
  switchTab: noop,
  reLaunch: noop,
  setNavigationBarTitle: noop,
  previewImage: noop,
  chooseMedia: noop,
  uploadFile: noop,
}, {
  get(target, prop) {
    if (prop in target) return target[prop];
    return noop;
  },
});

function createInstance(config) {
  const instance = {
    data: JSON.parse(JSON.stringify(config.data || {})),
    setData(patch, callback) {
      Object.assign(instance.data, patch || {});
      if (typeof callback === 'function') callback();
    },
    selectComponent: () => null,
    route: 'pages/test',
  };
  for (const key of Object.keys(config)) {
    if (typeof config[key] === 'function') instance[key] = config[key].bind(instance);
  }
  return instance;
}

async function api(method, path, token, body) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return response.json();
}

async function login(account) {
  const result = await api('POST', '/api/auth/login', null, { account, password: '123456' });
  return result.data;
}

function setSession(session) {
  store.token = session.token;
  store.user = session.user;
  appConfig.globalData = { token: session.token, user: session.user };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const PAGE_META = {
  'pages/home/home': { role: 'admin' },
  'pages/messages/messages': { role: 'admin' },
  'pages/profile/profile': { role: 'admin' },
  'pages/store/detail': { role: 'patient', options: { id: 1 } },
  'pages/doctor/detail': { role: 'patient', options: { id: 4 } },
  'pages/booking/create': { role: 'patient' },
  'pages/appointment/list': { role: 'patient' },
  'pages/appointment/detail': { role: 'patient' },
  'pages/record/list': { role: 'patient' },
  'pages/record/detail': { role: 'patient' },
  'pages/plan/list': { role: 'patient' },
  'pages/plan/detail': { role: 'patient' },
  'pages/bill/list': { role: 'patient' },
  'pages/bill/detail': { role: 'patient' },
  'pages/patient/list': { role: 'front' },
  'pages/patient/form': { role: 'front' },
  'pages/patient/detail': { role: 'front' },
  'pages/front/queue': { role: 'front' },
  'pages/front/roster': { role: 'front' },
  'pages/front/bill-create': { role: 'front' },
  'pages/doc/schedule': { role: 'doctor' },
  'pages/doc/request': { role: 'doctor' },
  'pages/doc/visit': { role: 'doctor' },
  'pages/doc/plan-form': { role: 'doctor' },
  'pages/admin/dashboard': { role: 'admin' },
  'pages/admin/template': { role: 'admin' },
  'pages/admin/roster': { role: 'admin' },
  'pages/admin/requests': { role: 'admin' },
  'pages/admin/staff': { role: 'admin' },
  'pages/admin/settings': { role: 'admin' },
  'pages/admin/finance': { role: 'admin' },
};

async function main() {
  const admin = await login('admin');
  const front = await login('front01');
  const doctor = await login('doctor01');
  const patient = await login('patient01');
  const sessions = { admin, front, doctor, patient };

  const patientAppointments = await api('GET', '/api/appointments?pageSize=10', patient.token);
  const patientVisits = await api('GET', '/api/visits?pageSize=10', patient.token);
  const patientPlans = await api('GET', '/api/plans?pageSize=10', patient.token);
  const patientBills = await api('GET', '/api/bills?pageSize=10', patient.token);
  const frontPatients = await api('GET', '/api/patients?pageSize=10', front.token);
  const doctorVisits = await api('GET', '/api/visits?pageSize=10', doctor.token);
  const doctorPlans = await api('GET', '/api/plans?pageSize=10', doctor.token);

  const ids = {
    patientAppointmentId: patientAppointments.data?.list?.[0]?.id,
    patientVisitId: patientVisits.data?.list?.[0]?.id,
    patientPlanId: patientPlans.data?.list?.[0]?.id,
    patientBillId: patientBills.data?.list?.[0]?.id,
    patientId: frontPatients.data?.list?.[0]?.id,
    doctorVisitId: doctorVisits.data?.list?.[0]?.id,
    doctorPlanId: doctorPlans.data?.list?.[0]?.id,
    doctorPatientId: doctorPlans.data?.list?.[0]?.patientId,
  };

  PAGE_META['pages/appointment/detail'].options = { id: ids.patientAppointmentId };
  PAGE_META['pages/record/detail'].options = { id: ids.patientVisitId };
  PAGE_META['pages/plan/detail'].options = { id: ids.patientPlanId };
  PAGE_META['pages/bill/detail'].options = { id: ids.patientBillId };
  PAGE_META['pages/patient/detail'].options = { id: ids.patientId };
  PAGE_META['pages/front/bill-create'].options = { patientId: ids.patientId };
  PAGE_META['pages/doc/visit'].options = { id: ids.doctorVisitId };
  PAGE_META['pages/doc/plan-form'].options = { patientId: ids.doctorPatientId, id: ids.doctorPlanId };

  const appJson = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'miniprogram', 'app.json'), 'utf8'));

  for (const page of appJson.pages) {
    if (page === 'pages/login/login') continue;
    const meta = PAGE_META[page];
    if (!meta) {
      errors.push(`未配置页面联调角色: ${page}`);
      continue;
    }
    setSession(sessions[meta.role]);
    capturedPage = null;
    try {
      // 清 require 缓存，确保页面重新执行
      const miniprogramRoot = require('node:path').resolve(__dirname, '..', 'miniprogram');
      for (const key of Object.keys(require.cache)) {
        if (key.startsWith(miniprogramRoot)) delete require.cache[key];
      }
      require(require('node:path').join(miniprogramRoot, `${page}.js`));
      if (!capturedPage) throw new Error('Page 未注册');
      const instance = createInstance(capturedPage);
      const options = meta.options || {};
      await instance.onLoad?.(options);
      await instance.onShow?.();
      await sleep(900);
      instance.onHide?.();
      instance.onUnload?.();
      const keys = Object.keys(instance.data || {});
      results.push({ page, role: meta.role, keys: keys.length });
      if (!keys.length) errors.push(`页面 data 为空: ${page}`);
    } catch (error) {
      errors.push(`页面运行失败: ${page}: ${error.message}`);
    }
  }

  console.log(`\n联调页面 ${results.length} 个`);
  for (const result of results) console.log(`  OK  ${result.page} [${result.role}] data=${result.keys}`);
  if (errors.length) {
    console.log(`\n错误 ${errors.length} 条：`);
    for (const error of errors) console.log(`  FAIL  ${error}`);
    process.exitCode = 1;
  } else {
    console.log('\n页面联调检查通过 ✅');
  }
}

process.on('unhandledRejection', (reason) => {
  errors.push(`未处理的 Promise 拒绝: ${reason && reason.message ? reason.message : reason}`);
});

main().catch((error) => {
  console.error('联调异常:', error);
  process.exitCode = 1;
});
