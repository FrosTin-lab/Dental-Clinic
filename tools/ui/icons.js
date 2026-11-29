/**
 * 生成小程序图标样式（SVG data URI，纯 CSS 背景图，无需字体/图片文件）
 * 用法：node tools/ui/icons.js
 * 输出：miniprogram/assets/icons.wxss
 */
const fs = require('node:fs');
const path = require('node:path');

const COLORS = {
  base: '#344054',
  brand: '#0F6B5C',
  white: '#FFFFFF',
};

// 24x24 线性图标，COLOR 由模板注入
const ICONS = {
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3.2v3.4M16 3.2v3.4"/>',
  'calendar-check': '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3.2v3.4M16 3.2v3.4M9.2 14.8l2 2 4-4.4"/>',
  clock: '<circle cx="12" cy="12" r="8.6"/><path d="M12 7.4V12.2l3.2 2"/>',
  user: '<circle cx="12" cy="8.2" r="3.6"/><path d="M5 20c0-3.6 3.1-5.8 7-5.8s7 2.2 7 5.8"/>',
  users: '<circle cx="9" cy="8.4" r="3.2"/><path d="M3 19.5c0-3.2 2.7-5.3 6-5.3s6 2.1 6 5.3"/><path d="M16 5.4a3.2 3.2 0 0 1 0 6M17.2 14.4c2.3.4 3.8 2 3.8 5.1"/>',
  'user-plus': '<circle cx="10" cy="8.4" r="3.4"/><path d="M3.5 20c0-3.5 2.9-5.6 6.5-5.6 1.2 0 2.3.2 3.3.6M18.5 8.5v6M15.5 11.5h6"/>',
  clipboard: '<rect x="5.5" y="4.5" width="13" height="16" rx="2.5"/><path d="M9 4.5V3.6c0-.6.5-1.1 1.1-1.1h3.8c.6 0 1.1.5 1.1 1.1v.9M9 11h6M9 15h4"/>',
  'clipboard-check': '<rect x="5.5" y="4.5" width="13" height="16" rx="2.5"/><path d="M9 4.5V3.6c0-.6.5-1.1 1.1-1.1h3.8c.6 0 1.1.5 1.1 1.1v.9M9 13.6l2 2 4-4.4"/>',
  'file-text': '<path d="M7 3.5h6.5L18.5 8v12.5H7z"/><path d="M13.4 3.6V8h4.9M9.8 12.6h5.4M9.8 16h5.4"/>',
  'file-chart': '<path d="M7 3.5h6.5L18.5 8v12.5H7z"/><path d="M13.4 3.6V8h4.9M10 17.2v-3M13.2 17.2v-5.4M16.4 17.2v-1.8"/>',
  'credit-card': '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M6.5 14.6h4"/>',
  wallet: '<path d="M4.2 7.8c0-1.2 1-2.2 2.2-2.2h11.2c1.2 0 2.2 1 2.2 2.2v10.4c0 1.2-1 2.2-2.2 2.2H6.4c-1.2 0-2.2-1-2.2-2.2z"/><path d="M4.2 8.4h9.4M14 12.2h5.8M2.6 10.6h6.2"/>',
  chart: '<path d="M4 20h16"/><rect x="5.4" y="11.4" width="3.4" height="8.6" rx="1"/><rect x="10.3" y="6.4" width="3.4" height="13.6" rx="1"/><rect x="15.2" y="9.4" width="3.4" height="10.6" rx="1"/>',
  sliders: '<path d="M4 7h6M14 7h6M4 12h10M18 12h2M4 17h3M11 17h9"/><circle cx="12" cy="7" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="9" cy="17" r="2"/>',
  megaphone: '<path d="M4 10.6v3c0 .6.5 1.1 1.1 1.1h2.1L14 19V5L7.2 9.5H5.1c-.6 0-1.1.5-1.1 1.1z"/><path d="M17.2 9.2a4.1 4.1 0 0 1 0 5.6"/>',
  store: '<path d="M4 9.4l1.5-4.4h13L20 9.4"/><path d="M4 9.4v10.1h16V9.4"/><path d="M10 19.5v-5h4v5"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.4"/><path d="M15.5 15.5l5 5"/>',
  bell: '<path d="M18.2 16.6H5.8c1-1.1 1.4-2 1.4-3.6v-2.4a4.8 4.8 0 0 1 9.6 0V13c0 1.6.4 2.5 1.4 3.6z"/><path d="M10.2 19.2a1.9 1.9 0 0 0 3.6 0"/>',
  lock: '<rect x="4.8" y="10.2" width="14.4" height="9.6" rx="2.2"/><path d="M8.2 10.2V7.8a3.8 3.8 0 0 1 7.6 0v2.4"/><path d="M12 14.2v2.2"/>',
  globe: '<circle cx="12" cy="12" r="8.6"/><path d="M3.4 12h17.2M12 3.4c2.4 2.3 3.6 5.3 3.6 8.6s-1.2 6.3-3.6 8.6c-2.4-2.3-3.6-5.3-3.6-8.6S9.6 5.7 12 3.4z"/>',
  info: '<circle cx="12" cy="12" r="8.6"/><path d="M12 11.2v5"/><circle cx="12" cy="7.9" r="1.15" fill="COLOR" stroke="none"/>',
  check: '<path d="M5 12.6l4.4 4.4L19 7.4"/>',
  'check-circle': '<circle cx="12" cy="12" r="8.6"/><path d="M8.2 12.2l2.7 2.7 5-5.2"/>',
  warning: '<path d="M12 4.2l8.4 15.2H3.6z"/><path d="M12 9.6v4.2"/><circle cx="12" cy="16.6" r="1.15" fill="COLOR" stroke="none"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  swap: '<path d="M4 7.5h13.5L14 4.2M20 16.5H6.5L10 19.8"/>',
  upload: '<path d="M12 16.2V5.2M7.6 9.6L12 5.2l4.4 4.4"/><path d="M4.5 17.4v2.2h15v-2.2"/>',
  location: '<path d="M12 20.8c3.1-3 6.6-6.4 6.6-10.2A6.6 6.6 0 0 0 5.4 10.6c0 3.8 3.5 7.2 6.6 10.2z"/><circle cx="12" cy="10.4" r="2.4"/>',
  phone: '<path d="M8.5 3.8h2l1.4 3.6-1.8 1.2a11 11 0 0 0 5.3 5.3l1.2-1.8 3.6 1.4v2c0 1.2-.9 2.1-2.1 2.1C10.9 17.6 6.4 13.1 6.4 5.9c0-1.2.9-2.1 2.1-2.1z"/>',
  message: '<path d="M4.2 5h15.6v10.6H9.4L4.2 20z"/><path d="M8 9h8M8 12.2h5"/>',
  shield: '<path d="M12 3.4l7 2.6v5.6c0 4.4-3 8-7 9-4-1-7-4.6-7-9V6z"/><path d="M9 12l2.2 2.2 4-4.4"/>',
  tooth: '<path d="M7.6 3.6c1.7 0 2.4.9 4.4.9s2.7-.9 4.4-.9c2.2 0 3.1 2.2 2.6 4.9l-.8 7.4c-.2 1.9-1.4 2.7-2.3 1.3l-1.6-2.8-1.7 4.2c-.6 1.5-2 1.5-2.6 0l-1.7-4.2-1.6 2.8c-.9 1.4-2.1.6-2.3-1.3l-.8-7.4c-.5-2.7.4-4.9 2.6-4.9z"/>',
  grid: '<rect x="3.6" y="3.6" width="7" height="7" rx="1.6"/><rect x="13.4" y="3.6" width="7" height="7" rx="1.6"/><rect x="3.6" y="13.4" width="7" height="7" rx="1.6"/><rect x="13.4" y="13.4" width="7" height="7" rx="1.6"/>',
  'arrow-right': '<path d="M4.5 12h15M13.5 6l6 6-6 6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  edit: '<path d="M4.5 19.5l.9-4L16.2 4.7l3.1 3.1L8.5 18.6z"/><path d="M14.6 6.3l3.1 3.1"/>',
  hospital: '<rect x="4.5" y="6.8" width="15" height="13.7" rx="2"/><path d="M4.5 6.8L6.8 3.4h10.4l2.3 3.4"/><path d="M12 10.6v6M9 13.6h6"/>',
  bed: '<path d="M3.5 19.5v-9M3.5 15.5h17M20.5 19.5V12a3 3 0 0 0-3-3h-6v6.5"/><circle cx="7.6" cy="11.6" r="2.2"/>',
  toolbox: '<rect x="3.5" y="8" width="17" height="11" rx="2"/><path d="M8.8 8V5.8c0-1 .8-1.8 1.8-1.8h2.8c1 0 1.8.8 1.8 1.8V8M3.5 12.6h17"/>',
};

const esc = (s) => s.replace(/"/g, "'");
const encode = (body) => `url("data:image/svg+xml;base64,${Buffer.from(body).toString('base64')}")`;
const svg = (name, color) => encode(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[name].replace(/COLOR/g, color)}</svg>`,
);

const lines = [];
lines.push('/* ===== 图标（SVG data URI，由 tools/ui/icons.js 生成，请勿手改） ===== */');
lines.push('.ico { display: inline-block; width: 40rpx; height: 40rpx; background-repeat: no-repeat; background-position: center; background-size: 100% 100%; flex-shrink: 0; vertical-align: middle; }');
lines.push('.ico-sm { width: 32rpx; height: 32rpx; }');
lines.push('.ico-xs { width: 26rpx; height: 26rpx; }');
lines.push('.ico-lg { width: 48rpx; height: 48rpx; }');
lines.push('.ico-xl { width: 56rpx; height: 56rpx; }');
for (const name of Object.keys(ICONS)) {
  if (!/^[a-z]/.test(name)) continue;
  lines.push(`.ico-${name} { background-image: ${esc(svg(name, COLORS.base))}; }`);
}
for (const name of Object.keys(ICONS)) {
  lines.push(`.ico-brand.ico-${name}, .ico-brand .ico-${name} { background-image: ${esc(svg(name, COLORS.brand))}; }`);
}
for (const name of Object.keys(ICONS)) {
  lines.push(`.ico-white.ico-${name}, .ico-white .ico-${name} { background-image: ${esc(svg(name, COLORS.white))}; }`);
}

const out = path.resolve(__dirname, '../../miniprogram/assets/icons.wxss');
fs.writeFileSync(out, `${lines.join('\n')}\n`, 'utf8');
console.log(`icons: ${Object.keys(ICONS).length} 个 -> ${out} (${(fs.statSync(out).size / 1024).toFixed(1)} KB)`);

// 预览页：headless Chrome 截图用
const toPx = (css) => css.replace(/(-?\d*\.?\d+)rpx/g, (_, n) => `${n / 2}px`);
const previewCss = toPx(lines.slice(1).join('\n'));
const cells = Object.keys(ICONS).map((name) => `<div class="cell"><div class="ico ico-${name}"></div><span>${name}</span></div>`).join('');
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box}
body{margin:0;padding:20px;background:#fff;font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif}
.grid{display:grid;grid-template-columns:repeat(7,1fr);gap:14px 10px}
.cell{display:flex;flex-direction:column;align-items:center;gap:6px;font-size:10px;color:#667085}
${previewCss}
</style></head><body><div class="grid">${cells}</div></body></html>`;
fs.writeFileSync(path.resolve(__dirname, 'icons-preview.html'), html, 'utf8');
console.log('preview -> tools/ui/icons-preview.html');
