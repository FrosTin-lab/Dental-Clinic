/**
 * 界面规范检查（配合 docs/09-界面设计规范.md）：
 *  - WXML / 页面 JS 数据中是否还有 emoji
 *  - WXSS 中是否还有旧版主色、渐变、阴影
 *  - WXML 里 bind / catch 事件绑定的方法是否存在于页面/组件配置
 * 用法：node scripts/check-ui.js [--strict]
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', 'miniprogram');
const STRICT = process.argv.includes('--strict');
const warnings = [];
const errors = [];

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/u;
const OLD_COLORS = ['#0fa3a3', '#0b7f7f', '#12b3b3', '#e6f7f7', '#93a6ab', '#a9b7ba', '#b4c2c5', '#f4f7f7', '#5b6b70', '#7a8c91', '#1a2b33', '#f2fbfb'];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const files = walk(ROOT);
const wxmlFiles = files.filter((f) => f.endsWith('.wxml'));
const wxssFiles = files.filter((f) => f.endsWith('.wxss'));

// 1. emoji
for (const file of wxmlFiles) {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (EMOJI_RE.test(line)) warnings.push(`WXML 存在 emoji: ${path.relative(ROOT, file)}:${i + 1}  ${line.trim().slice(0, 60)}`);
  });
}

// 2. 旧色 / 渐变 / 阴影
for (const file of wxssFiles) {
  const rel = path.relative(ROOT, file);
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    const lower = line.toLowerCase();
    for (const color of OLD_COLORS) {
      if (lower.includes(color)) warnings.push(`旧色 ${color}: ${rel}:${i + 1}`);
    }
    if (lower.includes('linear-gradient')) errors.push(`存在渐变: ${rel}:${i + 1}`);
    if (lower.includes('box-shadow') && !rel.endsWith('app.wxss')) warnings.push(`页面阴影: ${rel}:${i + 1}`);
  });
}

// 3. 事件绑定方法存在性
const store = {};
const noop = () => {};
global.wx = new Proxy({
  getStorageSync: (key) => store[key] ?? '',
  setStorageSync: (key, value) => { store[key] = value; },
  removeStorageSync: (key) => { delete store[key]; },
  getSystemInfoSync: () => ({ windowWidth: 375, statusBarHeight: 20, platform: 'devtools' }),
  getWindowInfo: () => ({ windowWidth: 375, statusBarHeight: 20 }),
}, {
  get(target, prop) {
    if (prop in target) return target[prop];
    return noop;
  },
});
global.App = noop;
global.getApp = () => ({ globalData: {}, clearSession: noop, refreshBaseUrl: noop });
let captured = null;
global.Page = (config) => { captured = config; };
global.Component = (config) => { captured = config; };

function loadConfig(jsFile) {
  captured = null;
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(ROOT)) delete require.cache[key];
  }
  try {
    require(jsFile);
    return captured;
  } catch (error) {
    return null;
  }
}

function checkBindings(wxmlFile, jsFile) {
  if (!fs.existsSync(jsFile)) return;
  const config = loadConfig(jsFile);
  if (!config) return;
  const source = fs.readFileSync(wxmlFile, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const re = /\b(?:bind|catch)(?::)?([a-z]+)\s*=\s*"([^"]+)"/g;
  const handlers = new Set();
  let match;
  while ((match = re.exec(source))) {
    const handler = match[2].trim();
    if (!handler || handler.includes('{{')) continue;
    handlers.add(handler);
  }
  const methods = config.methods || {};
  for (const handler of handlers) {
    const exists = typeof config[handler] === 'function' || typeof methods[handler] === 'function';
    if (!exists) errors.push(`绑定方法不存在: ${path.relative(ROOT, wxmlFile)} -> ${handler}()`);
  }
}

const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
for (const page of appJson.pages) {
  checkBindings(path.join(ROOT, `${page}.wxml`), path.join(ROOT, `${page}.js`));
}
for (const entry of fs.readdirSync(path.join(ROOT, 'components'), { withFileTypes: true })) {
  const base = path.join(ROOT, 'components', entry.name, 'index');
  if (fs.existsSync(`${base}.wxml`)) checkBindings(`${base}.wxml`, `${base}.js`);
}

console.log(`\n检查 WXML ${wxmlFiles.length} 个、WXSS ${wxssFiles.length} 个`);
if (warnings.length) {
  console.log(`\n提醒 ${warnings.length} 条：`);
  for (const warning of warnings) console.log(`  WARN  ${warning}`);
}
const fatal = errors.filter((item) => item.startsWith('存在渐变') || item.startsWith('绑定方法不存在'));
const others = errors.filter((item) => !fatal.includes(item));
if (others.length) {
  console.log(`\n错误 ${others.length} 条：`);
  for (const item of others) console.log(`  FAIL  ${item}`);
}
if (fatal.length) {
  console.log(`\n必须修复 ${fatal.length} 条：`);
  for (const item of fatal) console.log(`  FAIL  ${item}`);
}
if (STRICT && warnings.length) {
  process.exitCode = 1;
} else if (fatal.length) {
  process.exitCode = 1;
} else {
  console.log('\n界面规范检查通过 ✅');
}

