/**
 * 小程序静态检查：
 *  - app.json 页面四件套是否存在
 *  - 所有 JSON 是否可解析
 *  - JS 语法（vm.Script 解析，不执行）
 *  - WXML 标签是否配对
 *  - 页面跳转地址是否已注册
 *  - 全局/页面组件路径是否存在
 *  - tabBar 图标是否存在
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', 'miniprogram');
const errors = [];
const warnings = [];

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const appJsonPath = path.join(ROOT, 'app.json');
const appJson = JSON.parse(read(appJsonPath));
const pageSet = new Set(appJson.pages);

// 页面四件套
for (const page of appJson.pages) {
  for (const ext of ['js', 'json', 'wxml', 'wxss']) {
    const file = path.join(ROOT, `${page}.${ext}`);
    if (!fs.existsSync(file)) errors.push(`缺少页面文件: ${page}.${ext}`);
  }
}

// 所有 JSON
for (const file of walk(ROOT)) {
  if (file.endsWith('.json')) {
    try { JSON.parse(read(file)); } catch (error) { errors.push(`JSON 解析失败: ${path.relative(ROOT, file)}: ${error.message}`); }
  }
}

// JS 语法
for (const file of walk(ROOT)) {
  if (!file.endsWith('.js')) continue;
  try {
    new vm.Script(read(file), { filename: file });
  } catch (error) {
    errors.push(`JS 语法错误: ${path.relative(ROOT, file)}: ${error.message}`);
  }
}

// WXML 标签配对 + 跳转地址
for (const file of walk(ROOT)) {
  if (!file.endsWith('.wxml')) continue;
  const source = read(file).replace(/<!--[\s\S]*?-->/g, '');
  const stack = [];
  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
  let match;
  while ((match = tagRe.exec(source))) {
    const full = match[0];
    const tag = match[1].toLowerCase();
    const attrs = match[2] || '';
    if (full.startsWith('</')) {
      if (!stack.length || stack[stack.length - 1] !== tag) {
        errors.push(`WXML 标签不配对: ${path.relative(ROOT, file)} 关闭 </${tag}>`);
      } else {
        stack.pop();
      }
    } else if (attrs.trim().endsWith('/')) {
      // 自闭合
    } else {
      stack.push(tag);
    }
  }
  if (stack.length) errors.push(`WXML 未闭合标签: ${path.relative(ROOT, file)} -> ${stack.join(',')}`);
}

// JS 中的页面跳转
for (const file of walk(ROOT)) {
  if (!file.endsWith('.js')) continue;
  const source = read(file);
  const re = /['"`](\/pages\/[A-Za-z0-9_\/-]+)(?:\?[^'"`]*)?['"`]/g;
  let match;
  while ((match = re.exec(source))) {
    const page = match[1].replace(/^\//, '');
    if (!pageSet.has(page)) errors.push(`跳转页面未注册: ${page} (${path.relative(ROOT, file)})`);
  }
}

// 组件
const componentPaths = new Set();
function collectComponents(json, sourceFile) {
  for (const [, component] of Object.entries(json.usingComponents || {})) {
    const rel = component.startsWith('/') ? component.slice(1) : path.join(path.dirname(sourceFile), component);
    const base = path.join(ROOT, rel);
    if (!componentPaths.has(base)) {
      componentPaths.add(base);
      for (const ext of ['js', 'json', 'wxml']) {
        if (!fs.existsSync(`${base}.${ext}`)) errors.push(`组件文件缺失: ${rel}.${ext}（${path.relative(ROOT, sourceFile)}）`);
      }
      if (fs.existsSync(`${base}.json`)) {
        try { collectComponents(JSON.parse(read(`${base}.json`)), `${base}.json`); } catch { /* ignore */ }
      }
    }
  }
}
collectComponents(appJson, 'app.json');
for (const page of appJson.pages) {
  const jsonFile = path.join(ROOT, `${page}.json`);
  if (!fs.existsSync(jsonFile)) continue;
  try { collectComponents(JSON.parse(read(jsonFile)), jsonFile); } catch { /* ignore */ }
}

// 页面里调用的 services 方法是否存在
const SERVICE_ROOT = path.join(ROOT, 'services');
const serviceCache = new Map();
for (const file of walk(path.join(ROOT, 'pages'))) {
  if (!file.endsWith('.js')) continue;
  const source = read(file);
  const requireRe = /(?:const|let|var)\s+(\w+)\s*=\s*require\(['"]\.\.\/\.\.\/services\/([\w-]+)['"]\)/g;
  let requireMatch;
  while ((requireMatch = requireRe.exec(source))) {
    const [, varName, serviceName] = requireMatch;
    const serviceFile = path.join(SERVICE_ROOT, `${serviceName}.js`);
    if (!fs.existsSync(serviceFile)) {
      errors.push(`引用了不存在的 services/${serviceName}.js（${path.relative(ROOT, file)}）`);
      continue;
    }
    try {
      if (!serviceCache.has(serviceName)) serviceCache.set(serviceName, require(serviceFile));
      const service = serviceCache.get(serviceName);
      const callRe = new RegExp(`\\b${varName}\\.(\\w+)\\s*\\(`, 'g');
      let callMatch;
      while ((callMatch = callRe.exec(source))) {
        if (typeof service[callMatch[1]] !== 'function') {
          errors.push(`services/${serviceName} 没有方法 ${callMatch[1]}（${path.relative(ROOT, file)}）`);
        }
      }
    } catch (error) {
      warnings.push(`无法加载 services/${serviceName}.js 做方法校验: ${error.message}`);
    }
  }
}

// tabBar
for (const item of appJson.tabBar?.list || []) {
  for (const key of ['iconPath', 'selectedIconPath']) {
    if (item[key] && !fs.existsSync(path.join(ROOT, item[key]))) errors.push(`tabBar 图标缺失: ${item[key]}`);
  }
  if (!pageSet.has(item.pagePath)) errors.push(`tabBar 页面未注册: ${item.pagePath}`);
}

// 页面标题
for (const page of appJson.pages) {
  const jsonFile = path.join(ROOT, `${page}.json`);
  if (!fs.existsSync(jsonFile)) continue;
  const data = JSON.parse(read(jsonFile));
  if (!data.navigationBarTitleText) warnings.push(`页面未设置标题: ${page}`);
}

console.log(`\n页面 ${appJson.pages.length} 个，组件 ${componentPaths.size} 个`);
if (warnings.length) {
  console.log(`\n警告 ${warnings.length} 条：`);
  for (const warning of warnings) console.log(`  WARN  ${warning}`);
}
if (errors.length) {
  console.log(`\n错误 ${errors.length} 条：`);
  for (const error of errors) console.log(`  FAIL  ${error}`);
  process.exitCode = 1;
} else {
  console.log('\n静态检查通过 ✅');
}
