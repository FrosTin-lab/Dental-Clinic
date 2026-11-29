# 牙牙-FT · 口腔预约管理

面向口腔门店的微信小程序预约管理系统（课程落地项目）。四个角色使用账号密码登录，覆盖「预约 → 确认 → 签到 → 就诊 → 病历/方案 → 收费 → 数据看板 → 排班审批」完整闭环。

## 作业提交信息

| 项 | 内容 |
|---|---|
| 体验版二维码 | `docs/体验版二维码.png`（有效期 7 天，换码流程见 [说明](docs/11-体验版二维码交付说明.md)） |
| 演示账号 | 见下方「登录」表，密码统一 `123456` |
| 技术栈 | 原生微信小程序 + Node.js 24 + Express 4 + SQLite |
| 目录 | `miniprogram/` 小程序 · `server/` 后端 · `deploy/` 部署脚本 · `docs/` 文档 |
| 后端接口 | `https://api.frostin.cn`（阿里云 ECS + Docker + Caddy，已 ICP 备案） |

**扫码体验（微信扫一扫）**

![体验版二维码](docs/体验版二维码.png)

> 二维码有效期 7 天（当前这张 **2026-12-06 前有效**）。过期请在微信公众平台 → 版本管理 → 体验版重新生成，替换 `docs/体验版二维码.png` 后推送即可，详见 [换码说明](docs/11-体验版二维码交付说明.md)。

- 前端：原生微信小程序（无 npm、无构建、开发者工具直接运行）
- 界面：统一设计系统（白底细边框、深松绿主色、SVG 线性图标、无 emoji），规范见 [界面设计规范](docs/09-界面设计规范.md)
- 后端：Node.js 24 + Express 4 + JWT
- 数据库：SQLite（Node 内置 `node:sqlite`，单文件、零外部服务）
- 部署：阿里云 ECS（Ubuntu 22.04）+ Docker Compose + Caddy 自动 HTTPS
- 线上地址：网页版 `https://frostin.cn`（老师交作业用），接口 `https://api.frostin.cn`（小程序用）
- 当前 AppID：`wx97b963da1b1a8d8f`；开发版本 `1.0.2` 已上传（2026-11-19，界面改版）

## 快速开始

### 0. 一键启动（可选）

双击根目录的 `start-local.bat`，或在 PowerShell 执行：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/start-local.ps1
# 需要重置演示数据时：
powershell -ExecutionPolicy Bypass -File scripts/start-local.ps1 -Reset
```

### 1. 启动后端

```powershell
cd server
npm install
npm start
```

首次启动自动建表并写入演示数据。看到 `http://127.0.0.1:3000` 即成功。

```powershell
npm run reset   # 重新生成演示数据
npm test        # 领域规则单测
node scripts/smoke.js   # 端到端冒烟（需后端已启动）
```

### 2. 打开小程序

1. 微信开发者工具 → 导入项目 → 选择本仓库根目录。
2. AppID 可先用 `touristappid`（测试号）。
3. 详情 → 本地设置 → 勾选「不校验合法域名」。
4. 编译后进入登录页。

### 3. 登录

登录页点「一键体验」四个角色任意卡片，密码统一 `123456`。

| 角色 | 账号 | 姓名 |
|---|---|---|
| 患者 | `patient01` | 陈静 |
| 前台 | `front01` | 前台小雅 |
| 牙医 | `doctor01` | 王医生 |
| 管理者 | `admin` | 周院长 |

更多账号见 [docs/01-演示账号与演示脚本.md](docs/01-演示账号与演示脚本.md)。

## 功能

**患者**：门店/牙医简介、可约时段、提交预约、预约记录、取消、病历、检查报告、治疗方案（含知情确认）、缴费记录、站内消息。

**前台**：今日队列、代客预约、确认/改约/取消、签到叫号、患者建档、收费开单、线下收款、值班表只读。

**牙医**：我的排班、调班/请假/新增班次申请、本人预约、就诊工作台（牙位图/照片/治疗明细）、病历、治疗方案。

**管理者**：全连锁看板、周排班模板、一键生成值班表、排班审批（通过后自动改值班表并通知患者）、账号管理、门店/牙椅/项目价格/预约规则、财务与冲正、演示数据重置。

## 目录

```
miniprogram/          小程序（32 页 + 8 组件）
server/               后端（Express + SQLite）
  src/domain/         纯业务规则（可单测）
  src/routes/         接口
  db/schema.sql       表结构
  db/seed.js          演示数据（麓南店/后湖店）
deploy/               服务器脚本（初始化 setup-server / 体检 check / 备份 / 更新）
docs/                 部署手册、部署行动清单、接口、数据库、验收清单、演示脚本
scripts/              图标/页面生成、静态检查、pack-upload（打包上传到服务器）
Dockerfile            生产镜像
docker-compose.yml    生产编排（app + Caddy）
docker-compose.dev.yml 备案前 IP 演示
```

## 关键约定

- 无手机号注册、无微信授权、无在线支付；预约、收费全部走站内流程。
- 金额一律用整数分存储，前端格式化为元。
- 预约提交后为「待确认」，牙医/前台确认；前台代约直接「已确认」。
- 患者线上取消需提前 1 小时；前台不受限。
- 高风险方案（根管/正畸/种植/复杂拔牙）患者确认前必须勾选知情同意。
- 患者/牙医/前台/管理者数据范围分别为本人、本人、本店、全连锁，服务端强制校验。

## 文档

- [项目状态与决策](docs/00-项目状态与决策.md)
- [界面设计规范](docs/09-界面设计规范.md)
- [界面改版说明（含改版前后截图）](docs/08-界面改版说明.md)
- [演示账号与脚本](docs/01-演示账号与演示脚本.md)
- [**部署行动清单（阿里云，先看这个）**](docs/07-部署行动清单.md)
- [部署手册（阿里云 ECS/Docker/HTTPS）](docs/02-部署手册.md)
- [数据库设计](docs/03-数据库设计说明.md)
- [接口文档](docs/04-接口文档.md)
- [验收清单](docs/05-验收清单.md)
- [上传与手机预览说明](docs/06-上传与手机预览.md)

## 测试

```powershell
cd server
npm test
node scripts/smoke.js
cd ..
node scripts/check-miniprogram.js
node scripts/check-pages-runtime.js
node scripts/check-ui.js           # 界面规范：无 emoji / 无渐变 / 无旧色
node scripts/check-pages-live.js   # 需后端已启动
```

## 已知限制

- 不接微信支付，收费由前台确认线下收款。
- 通知仅站内消息，不发微信订阅消息。
- 演示数据重置会重建用户，需重新登录。
- 医疗类目正式发布需要资质；本项目定位为课程演示，使用开发版/预览版/体验版。


