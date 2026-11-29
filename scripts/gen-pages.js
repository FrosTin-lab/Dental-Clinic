const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', 'miniprogram');
const pages = {
  'pages/login/login': '登录',
  'pages/home/home': '首页',
  'pages/messages/messages': '消息',
  'pages/profile/profile': '我的',
  'pages/store/detail': '门店详情',
  'pages/doctor/detail': '牙医详情',
  'pages/booking/create': '预约挂号',
  'pages/appointment/list': '预约记录',
  'pages/appointment/detail': '预约详情',
  'pages/record/list': '病历与报告',
  'pages/record/detail': '病历详情',
  'pages/plan/list': '治疗方案',
  'pages/plan/detail': '方案详情',
  'pages/bill/list': '缴费记录',
  'pages/bill/detail': '费用详情',
  'pages/patient/list': '患者管理',
  'pages/patient/form': '患者建档',
  'pages/patient/detail': '患者档案',
  'pages/front/queue': '今日就诊队列',
  'pages/front/roster': '值班表',
  'pages/front/bill-create': '收费开单',
  'pages/doc/schedule': '我的排班',
  'pages/doc/request': '排班申请',
  'pages/doc/visit': '就诊工作台',
  'pages/doc/plan-form': '创建治疗方案',
  'pages/admin/dashboard': '数据看板',
  'pages/admin/template': '排班模板',
  'pages/admin/roster': '值班表管理',
  'pages/admin/requests': '排班审批',
  'pages/admin/staff': '账号管理',
  'pages/admin/settings': '基础配置',
  'pages/admin/finance': '财务与日结',
};

for (const [page, title] of Object.entries(pages)) {
  const fileBase = path.join(root, page);
  fs.mkdirSync(path.dirname(fileBase), { recursive: true });
  const files = {
    '.js': 'Page({ data: {}, onLoad() {} });\n',
    '.json': `${JSON.stringify({ navigationBarTitleText: title }, null, 2)}\n`,
    '.wxml': '<view class="page"><view class="container"><empty-state text="页面建设中" hint="该页面正在开发"></empty-state></view></view>\n',
    '.wxss': '',
  };
  for (const [ext, content] of Object.entries(files)) {
    const file = `${fileBase}${ext}`;
    if (!fs.existsSync(file)) fs.writeFileSync(file, content, 'utf8');
  }
}
console.log(`已生成 ${Object.keys(pages).length} 个页面占位文件`);
