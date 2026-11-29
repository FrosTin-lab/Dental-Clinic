/**
 * 页面加载级检查：用 Node 模拟 Page/Component/wx/getApp，
 * require 每个页面与组件，确认顶层代码不抛错、Page 配置存在。
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', 'miniprogram');
const errors = [];
const pageConfigs = [];

const store = {};
const noop = () => {};
global.wx = new Proxy({
  getStorageSync: (key) => store[key] ?? '',
  setStorageSync: (key, value) => { store[key] = value; },
  removeStorageSync: (key) => { delete store[key]; },
  getSystemInfoSync: () => ({ windowWidth: 375, statusBarHeight: 20, platform: 'devtools' }),
  getWindowInfo: () => ({ windowWidth: 375, statusBarHeight: 20 }),
  showToast: noop,
  showLoading: noop,
  hideLoading: noop,
  showModal: noop,
  switchTab: noop,
  reLaunch: noop,
  navigateTo: noop,
  setTabBarBadge: noop,
  removeTabBarBadge: noop,
  stopPullDownRefresh: noop,
  chooseMedia: noop,
  previewImage: noop,
  request: noop,
  uploadFile: noop,
}, {
  get(target, prop) {
    if (prop in target) return target[prop];
    return noop;
  },
});
let appConfig = null;
global.App = (config) => { appConfig = config; };
global.getApp = () => appConfig || { globalData: {}, clearSession: noop, refreshBaseUrl: noop };
let captured = null;
global.Page = (config) => { captured = config; };
global.Component = (config) => { captured = config; };

function load(file) {
  captured = null;
  try {
    // 清掉 require 缓存，保证每次执行顶层代码
    for (const key of Object.keys(require.cache)) {
      if (key.startsWith(ROOT)) delete require.cache[key];
    }
    require(file);
    return captured;
  } catch (error) {
    errors.push(`加载失败: ${path.relative(ROOT, file)}: ${error.message}`);
    return null;
  }
}

const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
for (const page of appJson.pages) {
  const jsFile = path.join(ROOT, `${page}.js`);
  const config = load(jsFile);
  if (!config) continue;
  if (typeof config.data !== 'object' || config.data === null) {
    errors.push(`Page data 不是对象: ${page}`);
  }
  if (typeof config.onLoad !== 'function' && typeof config.onShow !== 'function') {
    errors.push(`Page 未定义 onLoad/onShow: ${page}`);
  }
  pageConfigs.push({ page, config });
}

for (const entry of fs.readdirSync(path.join(ROOT, 'components'), { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const jsFile = path.join(ROOT, 'components', entry.name, 'index.js');
  if (!fs.existsSync(jsFile)) continue;
  const config = load(jsFile);
  if (!config) continue;
  if (!('properties' in config) && !config.methods) {
    errors.push(`Component 配置异常: components/${entry.name}`);
  }
}

console.log(`\n加载页面 ${pageConfigs.length} 个，组件 ${fs.readdirSync(path.join(ROOT, 'components')).length} 个`);
if (errors.length) {
  console.log(`错误 ${errors.length} 条：`);
  for (const error of errors) console.log(`  FAIL  ${error}`);
  process.exitCode = 1;
} else {
  console.log('页面加载检查通过 ✅');
}
