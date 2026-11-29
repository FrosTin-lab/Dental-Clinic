/* 牙牙-FT 网页版（H5）— 与小程序共用同一套后端 API
 * 无构建、无依赖，直接用浏览器打开即可。
 */
'use strict';

const API = '/api';
const LS_TOKEN = 'dft_token';
const LS_USER = 'dft_user';

const STATUS_TEXT = {
  pending: '待确认', confirmed: '已确认', checked_in: '已签到', in_progress: '诊疗中',
  completed: '已完成', cancelled: '已取消', no_show: '未到',
};
const TYPE_TEXT = { initial: '初诊', followup: '复诊', cleaning: '洁牙', emergency: '急诊' };
const ROLE_TEXT = { patient: '患者', front: '前台', doctor: '牙医', admin: '管理者' };
const REQ_STATUS = { pending: '待审批', approved: '已通过', rejected: '已驳回' };
const REQ_TYPE = { leave: '请假', swap: '调班', extra: '新增班次' };

const state = { token: localStorage.getItem(LS_TOKEN) || '', user: JSON.parse(localStorage.getItem(LS_USER) || 'null') };

/* ---------------- 基础工具 ---------------- */

const $app = document.getElementById('app');
const $toast = document.getElementById('toast');
let toastTimer = null;

function toast(msg) {
  $toast.textContent = msg;
  $toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $toast.classList.remove('show'), 2600);
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function money(cents) {
  return '¥' + (Number(cents || 0) / 100).toFixed(2);
}

function todayStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function weekdayText(dateStr) {
  const w = ['日', '一', '二', '三', '四', '五', '六'][new Date(dateStr + 'T00:00:00').getDay()];
  return '周' + w;
}

function statusTag(status) {
  const cls = ['cancelled', 'no_show'].includes(status) ? 'danger'
    : status === 'pending' ? 'warn'
      : ['completed'].includes(status) ? 'gray' : '';
  return `<span class="tag ${cls}">${STATUS_TEXT[status] || status}</span>`;
}

async function api(path, options = {}) {
  const headers = Object.assign({}, options.headers || {});
  if (state.token) headers.Authorization = 'Bearer ' + state.token;
  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(options.body);
  }
  const res = await fetch(API + path, Object.assign({}, options, { headers }));
  let payload = null;
  try { payload = await res.json(); } catch (e) { /* 非 JSON */ }
  if (res.status === 401) {
    logout(false);
    throw new Error('登录已过期，请重新登录');
  }
  if (!res.ok || (payload && payload.code !== 0)) {
    throw new Error((payload && payload.message) || `请求失败 (${res.status})`);
  }
  return payload ? payload.data : null;
}

function saveSession(token, user) {
  state.token = token;
  state.user = user;
  localStorage.setItem(LS_TOKEN, token);
  localStorage.setItem(LS_USER, JSON.stringify(user));
}

function logout(redirect = true) {
  state.token = '';
  state.user = null;
  localStorage.removeItem(LS_TOKEN);
  localStorage.removeItem(LS_USER);
  if (redirect) location.hash = '#/login';
}

/* ---------------- 路由 ---------------- */

const routes = [
  [/^#\/login$/, viewLogin],
  [/^#\/home$/, viewHome],
  [/^#\/booking$/, viewBooking],
  [/^#\/appointments$/, viewAppointments],
  [/^#\/queue$/, viewQueue],
  [/^#\/visit\/(\d+)$/, viewVisit],
  [/^#\/requests$/, viewRequests],
  [/^#\/dashboard$/, viewDashboard],
];

function router() {
  const hash = location.hash || '#/home';
  if (!state.token && !hash.startsWith('#/login')) {
    location.replace('#/login');
    return;
  }
  if (state.token && hash.startsWith('#/login')) {
    location.replace('#/home');
    return;
  }
  for (const [re, handler] of routes) {
    const m = hash.match(re);
    if (m) {
      Promise.resolve(handler.apply(null, m.slice(1)))
        .catch((err) => {
          console.error(err);
          toast(err.message || '加载失败');
        });
      return;
    }
  }
  location.replace('#/home');
}

window.addEventListener('hashchange', router);

/* ---------------- 布局 ---------------- */

function navFor(role) {
  const map = {
    patient: [['#/home', '首页'], ['#/booking', '预约'], ['#/appointments', '我的预约']],
    front: [['#/home', '工作台'], ['#/queue', '今日队列']],
    doctor: [['#/home', '我的今日']],
    admin: [['#/home', '总览'], ['#/dashboard', '数据看板'], ['#/requests', '排班审批']],
  };
  return map[role] || [['#/home', '首页']];
}

function shell(inner) {
  const u = state.user || {};
  const nav = navFor(u.role)
    .map(([href, label]) => `<a href="${href}" class="${location.hash === href ? 'active' : ''}">${label}</a>`)
    .join('');
  $app.innerHTML = `
    <div class="app">
      <header class="topbar">
        <div class="brand-mark">牙</div>
        <div class="brand-name">牙牙-FT</div>
        <nav class="nav">${nav}</nav>
        <div class="who">
          <span>${esc(u.name || '')}<span class="tag gray" style="margin-left:6px">${ROLE_TEXT[u.role] || ''}</span></span>
          <button class="btn btn-sm" id="btn-logout">退出</button>
        </div>
      </header>
      <main class="main">${inner}</main>
      <div class="footer">牙牙-FT · 口腔预约管理 · ${ROLE_TEXT[u.role] || ''}端</div>
    </div>`;
  const btn = document.getElementById('btn-logout');
  if (btn) btn.addEventListener('click', () => logout());
}

function pageHead(title, sub) {
  return `<div class="page-head"><h1>${esc(title)}</h1><p>${esc(sub || '')}</p></div>`;
}

/* ---------------- 登录 ---------------- */

function viewLogin() {
  $app.innerHTML = `
    <div class="login-wrap">
      <div class="login-card">
        <div class="brand">
          <div class="brand-mark">牙</div>
          <div>
            <div class="brand-name">牙牙-FT</div>
          </div>
        </div>
        <p class="brand-sub">口腔预约管理系统 · 网页版</p>
        <form id="login-form">
          <div class="field">
            <label>账号</label>
            <input id="account" name="account" autocomplete="username" placeholder="请输入账号" required>
          </div>
          <div class="field">
            <label>密码</label>
            <input id="password" name="password" type="password" autocomplete="current-password" placeholder="请输入密码" required>
          </div>
          <button class="btn btn-primary btn-block" type="submit" id="btn-login">登录</button>
        </form>
        <div class="quick">
          <div class="quick-title">演示账号（密码均为 123456）</div>
          <div class="quick-grid">
            <button class="quick-item" data-acc="patient01"><b>患者 · 陈静</b><span>patient01</span></button>
            <button class="quick-item" data-acc="front01"><b>前台 · 小雅（麓南）</b><span>front01</span></button>
            <button class="quick-item" data-acc="front02"><b>前台 · 小陈（后湖）</b><span>front02</span></button>
            <button class="quick-item" data-acc="doctor01"><b>牙医 · 王医生</b><span>doctor01</span></button>
            <button class="quick-item" data-acc="doctor04"><b>牙医 · 赵医生（后湖）</b><span>doctor04</span></button>
            <button class="quick-item" data-acc="admin"><b>管理者 · 周院长</b><span>admin</span></button>
          </div>
        </div>
      </div>
    </div>`;

  const form = document.getElementById('login-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btn-login');
    btn.disabled = true;
    try {
      const account = document.getElementById('account').value.trim();
      const password = document.getElementById('password').value;
      const data = await api('/auth/login', { method: 'POST', body: { account, password } });
      saveSession(data.token, data.user);
      toast(`欢迎，${data.user.name}`);
      location.hash = '#/home';
    } catch (err) {
      toast(err.message);
    } finally {
      btn.disabled = false;
    }
  });

  document.querySelectorAll('.quick-item').forEach((b) => {
    b.addEventListener('click', async () => {
      document.getElementById('account').value = b.dataset.acc;
      document.getElementById('password').value = '123456';
      form.requestSubmit();
    });
  });
}

/* ---------------- 首页（按角色） ---------------- */

async function viewHome() {
  const role = state.user.role;
  const data = await api('/home/summary');
  if (role === 'patient') return renderPatientHome(data);
  if (role === 'front') return renderFrontHome(data);
  if (role === 'doctor') return renderDoctorHome(data);
  return renderAdminHome(data);
}

function statCard(k, v, unit) {
  return `<div class="stat"><div class="k">${esc(k)}</div><div class="v">${esc(v)}${unit ? `<span class="u">${esc(unit)}</span>` : ''}</div></div>`;
}

function renderPatientHome(d) {
  const c = d.counts || {};
  const next = d.nextAppointment;
  const nextHtml = next
    ? `<div class="row">
         <div class="grow">
           <div class="t">${esc(next.date)} ${esc(next.startTime)}-${esc(next.endTime)} · ${esc(next.doctorName || '')}</div>
           <div class="m">${esc(next.storeName || '')} ｜ ${TYPE_TEXT[next.type] || next.type} ｜ ${statusTag(next.status)}</div>
         </div>
         <div class="acts"><a class="btn btn-sm" href="#/appointments">查看</a></div>
       </div>`
    : `<div class="empty">还没有预约，点下方「去预约」选择门店和时段</div>`;

  shell(`
    ${pageHead('我的首页', `${todayStr()} ${weekdayText(todayStr())}`)}
    <div class="stats">
      ${statCard('待就诊', c.upcoming || 0, '次')}
      ${statCard('就诊记录', c.visits || 0, '次')}
      ${statCard('治疗方案', c.plans || 0, '个')}
      ${statCard('待缴费', c.unpaidBills || 0, '单')}
    </div>
    <div class="card"><h2>下一次预约</h2>${nextHtml}</div>
    <div class="card">
      <h2>快捷操作</h2>
      <div class="acts">
        <a class="btn btn-primary" href="#/booking">去预约</a>
        <a class="btn" href="#/appointments">我的预约</a>
      </div>
    </div>
  `);
}

function renderFrontHome(d) {
  const c = d.counts || {};
  const queue = d.queue || [];
  const rows = queue.length
    ? queue.map((a) => `<div class="row">
        <div class="grow">
          <div class="t">${esc(a.startTime)} ${esc(a.patientName)} ${statusTag(a.status)}</div>
          <div class="m">${esc(a.doctorName || '')} ｜ ${TYPE_TEXT[a.type] || a.type}${a.queueNo ? ` ｜ 候诊号 ${esc(a.queueNo)}` : ''}</div>
        </div>
      </div>`).join('')
    : '<div class="empty">今天还没有预约</div>';

  shell(`
    ${pageHead(d.storeName || '前台工作台', `${todayStr()} ${weekdayText(todayStr())}`)}
    <div class="stats">
      ${statCard('今日预约', c.appointments || 0, '单')}
      ${statCard('候诊', c.waiting || 0, '人')}
      ${statCard('已签到', c.checkedIn || 0, '人')}
      ${statCard('待收金额', money(c.unpaidCents || 0))}
    </div>
    <div class="card"><h2>实时队列</h2>${rows}<div class="acts" style="margin-top:12px"><a class="btn btn-primary" href="#/queue">进入队列处理</a></div></div>
  `);
}

function renderDoctorHome(d) {
  const c = d.counts || {};
  const list = d.todayAppointments || [];
  const rows = list.length
    ? list.map((a) => `<div class="row">
        <div class="grow">
          <div class="t">${esc(a.startTime)} ${esc(a.patientName)} ${statusTag(a.status)}</div>
          <div class="m">${TYPE_TEXT[a.type] || a.type}${a.reason ? ' ｜ ' + esc(a.reason) : ''}</div>
        </div>
        <div class="acts">${actionForDoctor(a)}</div>
      </div>`).join('')
    : '<div class="empty">今天没有排到患者（周日麓南店休息，可切换后湖店账号）</div>';

  shell(`
    ${pageHead('我的今日', `${todayStr()} ${weekdayText(todayStr())} ｜ ${esc(state.user.title || '')}`)}
    <div class="stats">
      ${statCard('今日预约', c.todayAppointments || 0, '人')}
      ${statCard('候诊', c.waiting || 0, '人')}
      ${statCard('诊疗中', c.inProgress || 0, '人')}
      ${statCard('已完成', c.completed || 0, '人')}
    </div>
    <div class="card"><h2>今日患者</h2>${rows}</div>
  `);
  bindDoctorActions();
}

function actionForDoctor(a) {
  if (a.visitId) return `<a class="btn btn-sm btn-primary" href="#/visit/${a.visitId}">写病历</a>`;
  if (['confirmed', 'checked_in'].includes(a.status)) {
    return `<button class="btn btn-sm btn-primary" data-start="${a.id}">开始就诊</button>`;
  }
  return '';
}

function bindDoctorActions() {
  document.querySelectorAll('[data-start]').forEach((b) => {
    b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        const data = await api(`/appointments/${b.dataset.start}/start`, { method: 'POST' });
        toast('已开始就诊');
        location.hash = `#/visit/${data.visitId}`;
      } catch (err) {
        toast(err.message);
        b.disabled = false;
      }
    });
  });
}

function renderAdminHome(d) {
  const c = d.counts || {};
  shell(`
    ${pageHead('连锁总览', `${todayStr()} ${weekdayText(todayStr())}`)}
    <div class="stats">
      ${statCard('今日预约', c.todayAppointments || 0, '单')}
      ${statCard('今日接诊', c.todayVisits || 0, '人')}
      ${statCard('今日营收', money(c.todayRevenueCents || 0))}
      ${statCard('待审申请', c.pendingRequests || 0, '条')}
    </div>
    <div class="grid2">
      <div class="card"><h2>经营概览</h2>
        <div class="row"><div class="grow"><div class="t">在职医生</div></div><div>${c.doctors || 0} 人</div></div>
        <div class="row"><div class="grow"><div class="t">在册患者</div></div><div>${c.patients || 0} 人</div></div>
        <div class="row"><div class="grow"><div class="t">未结账单</div></div><div>${c.unpaidBills || 0} 单</div></div>
      </div>
      <div class="card"><h2>待办</h2>
        <div class="row"><div class="grow"><div class="t">排班申请待审批</div><div class="m">审批通过会自动改值班表并通知患者</div></div>
          <div class="acts"><a class="btn btn-sm btn-primary" href="#/requests">去审批</a></div></div>
        <div class="row"><div class="grow"><div class="t">数据看板</div><div class="m">营收趋势、医生业绩、项目结构</div></div>
          <div class="acts"><a class="btn btn-sm" href="#/dashboard">查看</a></div></div>
      </div>
    </div>
  `);
}

/* ---------------- 患者：预约 ---------------- */

async function viewBooking() {
  const [{ list: stores }, settings] = await Promise.all([
    api('/public/stores'),
    api('/public/settings'),
  ]);
  const storeId = stores[0] && stores[0].id;
  const doctors = (await api(`/public/doctors?storeId=${storeId}`)).list;
  const doctorId = doctors[0] && doctors[0].id;

  shell(`
    ${pageHead('预约就诊', '选择门店 → 医生 → 日期 → 时段')}
    <div class="card">
      <h2>1. 选择门店</h2>
      <div class="chips" id="store-chips">
        ${stores.map((s) => `<button class="chip ${s.id === storeId ? 'on' : ''}" data-store="${s.id}">${esc(s.name)}</button>`).join('')}
      </div>
      <div class="card-sub" id="store-info"></div>
    </div>
    <div class="card">
      <h2>2. 选择医生</h2>
      <div class="chips" id="doctor-chips">
        ${doctors.map((d) => `<button class="chip ${d.id === doctorId ? 'on' : ''}" data-doctor="${d.id}" data-title="${esc(d.title || '')}">${esc(d.name)}</button>`).join('')}
      </div>
    </div>
    <div class="card">
      <h2>3. 选择日期与时段</h2>
      <div class="chips" id="date-chips"></div>
      <div class="chips" id="slot-chips"></div>
      <div class="field" style="margin-top:14px">
        <label>就诊类型</label>
        <select id="bk-type">
          <option value="initial">初诊</option>
          <option value="followup" selected>复诊</option>
          <option value="cleaning">洁牙</option>
          <option value="emergency">急诊</option>
        </select>
      </div>
      <div class="field">
        <label>症状描述（选填）</label>
        <textarea id="bk-reason" placeholder="例如：右下后牙酸痛一周"></textarea>
      </div>
      <button class="btn btn-primary" id="bk-submit" disabled>提交预约</button>
      <div class="card-sub" style="margin-top:8px">小程序端提交后为「待确认」，前台或牙医确认后生效</div>
    </div>
  `);

  let curStore = storeId;
  let curDoctor = doctorId;
  let curDate = null;
  let curSlot = null;
  let days = [];
  let selStore = stores.find((s) => s.id === storeId);

  function paintStoreInfo() {
    const el = document.getElementById('store-info');
    if (el && selStore) el.textContent = `${selStore.address || ''} ｜ ${selStore.hours || ''}`;
  }
  paintStoreInfo();

  async function loadAvailability() {
    const data = await api(`/public/availability?doctorId=${curDoctor}&days=7`);
    days = data.days || [];
    const first = days.find((d) => d.availableCount > 0) || days[0];
    curDate = first ? first.date : null;
    curSlot = null;
    paintDates();
    paintSlots();
  }

  function paintDates() {
    document.getElementById('date-chips').innerHTML = days.map((d) => (
      `<button class="chip ${d.date === curDate ? 'on' : ''}" data-date="${d.date}" ${d.availableCount === 0 ? 'style="opacity:.5"' : ''}>
        ${d.date.slice(5)} ${weekdayText(d.date)}<br><span style="font-size:11px">余 ${d.availableCount}</span>
      </button>`
    )).join('');
    document.querySelectorAll('[data-date]').forEach((b) => {
      b.addEventListener('click', () => {
        curDate = b.dataset.date;
        curSlot = null;
        paintDates();
        paintSlots();
      });
    });
  }

  function paintSlots() {
    const day = days.find((d) => d.date === curDate);
    const slots = day ? day.slots : [];
    const wrap = document.getElementById('slot-chips');
    if (!slots.length) { wrap.innerHTML = '<div class="empty">这天没有排班</div>'; return; }
    wrap.innerHTML = slots.map((s) => {
      const disabled = s.status !== 'available';
      return `<button class="chip ${curSlot === s.startTime ? 'on' : ''} ${disabled ? 'off' : ''}"
        data-slot="${s.startTime}" ${disabled ? 'disabled' : ''}>${s.startTime}</button>`;
    }).join('');
    document.querySelectorAll('[data-slot]').forEach((b) => {
      b.addEventListener('click', () => {
        curSlot = b.dataset.slot;
        paintSlots();
        syncSubmit();
      });
    });
    syncSubmit();
  }

  function syncSubmit() {
    document.getElementById('bk-submit').disabled = !(curDoctor && curDate && curSlot);
  }

  document.querySelectorAll('[data-store]').forEach((b) => {
    b.addEventListener('click', async () => {
      curStore = Number(b.dataset.store);
      selStore = stores.find((s) => s.id === curStore);
      paintStoreInfo();
      document.querySelectorAll('[data-store]').forEach((x) => x.classList.toggle('on', x === b));
      const list = (await api(`/public/doctors?storeId=${curStore}`)).list;
      document.getElementById('doctor-chips').innerHTML = list
        .map((d) => `<button class="chip ${d.id === list[0].id ? 'on' : ''}" data-doctor="${d.id}">${esc(d.name)}</button>`).join('');
      bindDoctors();
      curDoctor = list[0] && list[0].id;
      await loadAvailability();
    });
  });

  function bindDoctors() {
    document.querySelectorAll('[data-doctor]').forEach((b) => {
      b.addEventListener('click', async () => {
        curDoctor = Number(b.dataset.doctor);
        document.querySelectorAll('[data-doctor]').forEach((x) => x.classList.toggle('on', x === b));
        await loadAvailability();
      });
    });
  }
  bindDoctors();

  document.getElementById('bk-submit').addEventListener('click', async (e) => {
    e.target.disabled = true;
    try {
      await api('/appointments', {
        method: 'POST',
        body: {
          doctorId: curDoctor,
          date: curDate,
          startTime: curSlot,
          type: document.getElementById('bk-type').value,
          reason: document.getElementById('bk-reason').value.trim(),
        },
      });
      toast('预约已提交，等待确认');
      location.hash = '#/appointments';
    } catch (err) {
      toast(err.message);
      e.target.disabled = false;
    }
  });

  await loadAvailability();
}

/* ---------------- 患者：我的预约 ---------------- */

async function viewAppointments() {
  const data = await api('/appointments?page=1&pageSize=20');
  const list = data.list || [];
  const rows = list.length
    ? list.map((a) => `<div class="row">
        <div class="grow">
          <div class="t">${esc(a.date)} ${esc(a.startTime)} · ${esc(a.doctorName || '')} ${statusTag(a.status)}</div>
          <div class="m">${esc(a.storeName || '')} ｜ ${TYPE_TEXT[a.type] || a.type} ｜ 单号 ${esc(a.no)}</div>
        </div>
        <div class="acts">${['pending', 'confirmed'].includes(a.status) ? `<button class="btn btn-sm" data-cancel="${a.id}">取消</button>` : ''}</div>
      </div>`).join('')
    : '<div class="empty">暂无预约记录</div>';

  shell(`
    ${pageHead('我的预约', `共 ${data.total || list.length} 条`)}
    <div class="card">${rows}</div>
  `);

  document.querySelectorAll('[data-cancel]').forEach((b) => {
    b.addEventListener('click', async () => {
      const reason = prompt('取消原因（可留空）') ?? null;
      if (reason === null) return;
      try {
        await api(`/appointments/${b.dataset.cancel}/cancel`, { method: 'POST', body: { reason } });
        toast('已取消');
        viewAppointments();
      } catch (err) { toast(err.message); }
    });
  });
}

/* ---------------- 前台：今日队列 ---------------- */

async function viewQueue() {
  const data = await api('/appointments/queue/today');
  const list = data.list || [];
  const rows = list.length
    ? list.map((a) => `<div class="row">
        <div class="grow">
          <div class="t">${esc(a.startTime)} ${esc(a.patientName)} ${statusTag(a.status)}${a.queueNo ? ` <span class="tag gray">候诊号 ${esc(a.queueNo)}</span>` : ''}</div>
          <div class="m">${esc(a.doctorName || '')} ｜ ${TYPE_TEXT[a.type] || a.type} ｜ ${esc(a.patientPhone || '')}</div>
        </div>
        <div class="acts">${queueActions(a)}</div>
      </div>`).join('')
    : '<div class="empty">今天队列为空（周日麓南店休息，可换后湖店前台账号看数据）</div>';

  shell(`
    ${pageHead('今日队列', `${data.date} ｜ 候诊 ${data.counts.waiting} ｜ 已签到 ${data.counts.checkedIn} ｜ 诊疗中 ${data.counts.inProgress}`)}
    <div class="card">${rows}</div>
  `);

  document.querySelectorAll('[data-checkin]').forEach((b) => {
    b.addEventListener('click', async () => {
      try {
        const r = await api(`/appointments/${b.dataset.checkin}/checkin`, { method: 'POST' });
        toast(`签到成功，候诊号 ${r.appointment.queueNo || ''}`);
        viewQueue();
      } catch (err) { toast(err.message); }
    });
  });
  document.querySelectorAll('[data-confirm]').forEach((b) => {
    b.addEventListener('click', async () => {
      try {
        await api(`/appointments/${b.dataset.confirm}/confirm`, { method: 'POST' });
        toast('已确认');
        viewQueue();
      } catch (err) { toast(err.message); }
    });
  });
}

function queueActions(a) {
  if (a.status === 'pending') return `<button class="btn btn-sm btn-primary" data-confirm="${a.id}">确认预约</button>`;
  if (a.status === 'confirmed') return `<button class="btn btn-sm btn-primary" data-checkin="${a.id}">签到</button>`;
  return '';
}

/* ---------------- 牙医：病历 ---------------- */

async function viewVisit(visitId) {
  const { visit, items } = await api(`/visits/${visitId}`);
  const itemRows = (items || []).length
    ? items.map((it) => `<div class="row"><div class="grow"><div class="t">${esc(it.name)}</div><div class="m">数量 ${it.quantity} ｜ ${money(it.unitPriceCents)} / 次</div></div><div>${money(it.amountCents)}</div></div>`).join('')
    : '<div class="empty">还没有治疗项目</div>';

  shell(`
    ${pageHead('就诊工作台', `${esc(visit.patientName)} ｜ ${esc(visit.date)} ｜ ${esc(visit.doctorName || '')}`)}
    <div class="card">
      <h2>病历</h2>
      <div class="field"><label>主诉</label><textarea id="v-chief">${esc(visit.chiefComplaint || '')}</textarea></div>
      <div class="field"><label>检查所见</label><textarea id="v-exam">${esc(visit.examResult || '')}</textarea></div>
      <div class="field"><label>诊断</label><textarea id="v-diag">${esc(visit.diagnosis || '')}</textarea></div>
      <div class="field"><label>医嘱</label><textarea id="v-advice">${esc(visit.advice || '')}</textarea></div>
      <div class="acts">
        <button class="btn btn-primary" id="v-save">保存病历</button>
        <button class="btn" id="v-complete">完成就诊并生成账单</button>
      </div>
      ${visit.patientAllergy ? `<div class="card-sub" style="margin-top:10px;color:#b42318">过敏史：${esc(visit.patientAllergy)}</div>` : ''}
    </div>
    <div class="card"><h2>本次治疗项目</h2>${itemRows}
      <div class="card-sub" style="margin-top:10px">项目由牙医在小程序端录入，网页版先展示；金额由服务端重算</div>
    </div>
  `);

  document.getElementById('v-save').addEventListener('click', async (e) => {
    e.target.disabled = true;
    try {
      await api(`/visits/${visitId}`, {
        method: 'PUT',
        body: {
          chiefComplaint: document.getElementById('v-chief').value,
          examResult: document.getElementById('v-exam').value,
          diagnosis: document.getElementById('v-diag').value,
          advice: document.getElementById('v-advice').value,
        },
      });
      toast('病历已保存');
    } catch (err) { toast(err.message); }
    finally { e.target.disabled = false; }
  });

  document.getElementById('v-complete').addEventListener('click', async (e) => {
    if (!confirm('完成就诊后会生成账单，确定吗？')) return;
    e.target.disabled = true;
    try {
      const r = await api(`/visits/${visitId}/complete`, { method: 'POST' });
      toast(`就诊完成，账单 ${money(r.totalCents)}`);
      location.hash = '#/home';
    } catch (err) {
      toast(err.message);
      e.target.disabled = false;
    }
  });
}

/* ---------------- 管理者：排班审批 ---------------- */

async function viewRequests() {
  const data = await api('/schedule/requests');
  const list = data.list || [];
  const rows = list.length
    ? list.map((r) => `<div class="row">
        <div class="grow">
          <div class="t">${esc(r.doctorName)} · ${REQ_TYPE[r.type] || r.type}
            <span class="tag ${r.status === 'pending' ? 'warn' : r.status === 'approved' ? '' : 'gray'}">${REQ_STATUS[r.status] || r.status}</span></div>
          <div class="m">${esc(r.fromShiftDate || r.targetDate || '')} ${esc(r.fromShiftPeriod || r.targetPeriod || '')} ｜ 理由：${esc(r.reason || '无')}</div>
        </div>
        <div class="acts">
          ${r.status === 'pending' ? `<button class="btn btn-sm btn-primary" data-approve="${r.id}">通过</button>
          <button class="btn btn-sm" data-reject="${r.id}">驳回</button>` : ''}
        </div>
      </div>`).join('')
    : '<div class="empty">暂无排班申请</div>';

  shell(`
    ${pageHead('排班审批', '通过后自动调整值班表，并通知受影响患者')}
    <div class="card">${rows}</div>
  `);

  document.querySelectorAll('[data-approve]').forEach((b) => {
    b.addEventListener('click', async () => {
      try {
        const r = await api(`/schedule/requests/${b.dataset.approve}/approve`, { method: 'POST', body: { note: '网页版审批通过' } });
        toast(`已通过，影响 ${r.affected || 0} 个预约`);
        viewRequests();
      } catch (err) { toast(err.message); }
    });
  });
  document.querySelectorAll('[data-reject]').forEach((b) => {
    b.addEventListener('click', async () => {
      const note = prompt('驳回理由');
      if (note === null) return;
      try {
        await api(`/schedule/requests/${b.dataset.reject}/reject`, { method: 'POST', body: { note } });
        toast('已驳回');
        viewRequests();
      } catch (err) { toast(err.message); }
    });
  });
}

/* ---------------- 管理者：数据看板 ---------------- */

async function viewDashboard() {
  const d = await api('/dashboard/overview?days=7');
  const c = d.cards || {};
  const doctors = d.doctors || [];
  const docRows = doctors.length
    ? doctors.map((x) => `<tr><td>${esc(x.name)}</td><td>${x.appointments || 0}</td><td>${x.visits || 0}</td><td>${money(x.revenueCents || 0)}</td></tr>`).join('')
    : '<tr><td colspan="4">无数据</td></tr>';

  const trend = d.trend || [];
  const maxRev = Math.max(1, ...trend.map((t) => t.revenueCents || 0));
  const bars = trend.map((t) => {
    const h = Math.round(((t.revenueCents || 0) / maxRev) * 90) + 4;
    return `<div style="flex:1;text-align:center">
      <div style="height:96px;display:flex;align-items:flex-end;justify-content:center">
        <div style="width:60%;height:${h}px;background:var(--green);border-radius:6px 6px 0 0" title="${money(t.revenueCents || 0)}"></div>
      </div>
      <div style="font-size:11px;color:#98a2b3;margin-top:4px">${esc((t.date || '').slice(5))}</div>
    </div>`;
  }).join('');

  shell(`
    ${pageHead('数据看板', `${d.dateFrom} ~ ${d.dateTo}`)}
    <div class="stats">
      ${statCard('预约量', c.appointments || 0, '单')}
      ${statCard('接诊量', c.completedVisits || 0, '人')}
      ${statCard('营收', money(c.revenueCents || 0))}
      ${statCard('未到率', (c.noShowRate != null ? c.noShowRate : 0) + '%')}
    </div>
    <div class="card"><h2>近 7 天营收</h2><div style="display:flex;gap:8px;align-items:flex-end">${bars || '<div class="empty">无数据</div>'}</div></div>
    <div class="card"><h2>医生业绩</h2>
      <table class="table"><tr><th>医生</th><th>预约</th><th>接诊</th><th>营收</th></tr>${docRows}</table>
    </div>
  `);
}

/* ---------------- 启动 ---------------- */

router();
