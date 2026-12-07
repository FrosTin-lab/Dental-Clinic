# 牙牙-FT · 口腔预约管理系统

面向口腔门店的微信小程序预约管理系统。四个角色使用账号密码登录，覆盖「预约 → 确认 → 签到 → 就诊 → 病历/方案 → 收费 → 数据看板 → 排班审批」的完整业务闭环。

- 前端：原生微信小程序（无 npm、无构建，开发者工具直接运行）
- 后端：Node.js 24 + Express 4 + JWT
- 数据库：SQLite（Node 内置 `node:sqlite`，单文件、零外部服务）
- 需求文档：[牙医诊所管理系统分析与设计.docx](牙医诊所管理系统分析与设计.docx)

## 扫码体验

![体验版二维码（2026-12-15 前有效）](docs/体验版二维码-2026-12-15.png)

> 微信扫一扫进入体验版（需先被加为体验成员）。当前二维码生成于 2026-12-08，有效期至 **2026-12-15**，之后请联系作者换码；首次扫码进入后，可在微信「最近使用 / 我的小程序」里长期打开，不再依赖二维码。
> 演示账号见下方表格，密码统一 `123456`。

## 功能

**患者端**：门店/牙医简介、可约时段、提交预约、预约记录、取消预约、病历、检查报告、治疗方案（含知情确认）、缴费记录、站内消息。

**前台端**：今日队列、代客预约、确认/改约/取消、签到叫号、患者建档、收费开单、线下收款、值班表（只读）。

**牙医端**：我的排班、调班/请假/新增班次申请、本人预约、就诊工作台（牙位图/照片/治疗明细）、病历、治疗方案。

**管理端**：全连锁数据看板、周排班模板、一键生成值班表、排班审批（通过后自动改值班表并通知患者）、账号管理、门店/牙椅/项目价格/预约规则、财务与冲正、演示数据重置。

## 界面截图

| 登录 | 患者首页 |
|---|---|
| ![登录](docs/screenshots/01-login.png) | ![患者首页](docs/screenshots/02-patient-home.png) |

| 前台今日队列 | 牙医就诊工作台 |
|---|---|
| ![前台队列](docs/screenshots/16-front-queue.png) | ![就诊工作台](docs/screenshots/26-doctor-visit.png) |

| 管理者数据看板 |
|---|
| ![数据看板](docs/screenshots/29-admin-dashboard.png) |

## 演示账号

| 角色 | 账号 | 姓名 | 门店 |
|---|---|---|---|
| 患者 | `patient01` | 陈静 | 麓南店 |
| 患者 | `patient02` | 刘洋 | 后湖店 |
| 患者 | `patient03` | 周敏 | 麓南店 |
| 前台 | `front01` | 前台小雅 | 麓南店 |
| 前台 | `front02` | 前台小陈 | 后湖店 |
| 牙医 | `doctor01` | 王医生（牙体牙髓） | 麓南店 |
| 牙医 | `doctor02` | 李医生（种植修复） | 麓南店 |
| 牙医 | `doctor03` | 张医生（口腔正畸） | 后湖店 |
| 牙医 | `doctor04` | 赵医生（综合/儿牙） | 后湖店 |
| 管理者 | `admin` | 周院长 | 连锁总部 |

> 密码统一为 `123456`。演示数据随数据库首次启动自动生成（2 门店 / 10 账号 / 8 患者 / 30 项目 / 130+ 值班 / 80+ 预约）。

## 目录结构

```
miniprogram/          小程序（32 页 + 8 个公共组件）
  pages/              按角色分：patient、front、doc、admin、公共页
  components/         date-strip / slot-picker / tooth-chart / photo-picker 等
  services/           按领域封装的接口调用
  utils/              请求、鉴权、格式化
server/               后端（Express + SQLite）
  src/domain/         纯业务规则（可单测）
  src/routes/         13 个路由模块
  src/middleware/     鉴权与错误处理
  db/schema.sql       表结构
  db/seed.js          演示数据
  tests/              领域规则单测
  public/             附加的网页版（可选，小程序不依赖）
deploy/               服务器脚本（初始化 / 体检 / 备份 / 更新 / 日志）
docs/
  03-数据库设计说明.md
  04-接口文档.md
  screenshots/        界面截图
  体验版二维码.png
Dockerfile            生产镜像（Node 24 + 依赖）
docker-compose.yml    生产编排（app + Caddy 自动 HTTPS）
docker-compose.dev.yml 备案前的 IP 演示编排
Caddyfile             HTTPS 反向代理配置
project.config.json   微信开发者工具项目配置（AppID: wx97b963da1b1a8d8f）
```

## 本地运行

### 1. 启动后端

```bash
cd server
npm install
npm start          # http://127.0.0.1:3000
```

首次启动自动建表并写入演示数据。验证：浏览器打开 `http://127.0.0.1:3000/api/health`。

```bash
npm test           # 领域规则单测
npm run reset      # 重新生成演示数据
```

环境变量见 `server/.env.example`（端口、数据库路径、JWT 密钥等）。

### 2. 打开小程序

1. 微信开发者工具 → 导入项目 → 选择本仓库根目录（`project.config.json` 所在目录）
2. 详情 → 本地设置 → 勾选「不校验合法域名」（本地调试时）
3. 编译后进入登录页，点「一键体验」四个角色任一卡片，或输入演示账号

接口地址在 `miniprogram/config/index.js`：本地默认 `http://127.0.0.1:3000`；也可在登录页点「服务设置」临时修改。

## 部署（Docker）

后端已容器化，一条命令拉起「应用 + Caddy 自动 HTTPS」：

```bash
cp .env.example .env       # 填 DOMAIN（API 域名）和 JWT_SECRET（openssl rand -hex 32）
docker compose up -d --build
docker compose ps
curl https://你的API域名/api/health
```

- `Dockerfile`：基于 `node:24-slim`，`npm ci --omit=dev` 装依赖，构建时走 npmmirror
- `docker-compose.yml`：`app`（内部 3000）+ `caddy`（80/443，自动申请 Let's Encrypt 证书）
- `docker-compose.dev.yml`：域名备案前用「公网 IP + 端口」演示的编排
- `deploy/` 脚本：`setup-server.sh`（初始化服务器）、`check.sh`（部署体检）、`backup.sh`（SQLite 热备 + uploads 打包）、`update.sh`（拉代码重建）、`check-demo.sh`（演示前自检）、`tail-requests.sh`（实时查看接口调用）

数据持久化在宿主机 `server/data` 与 `server/uploads`，容器重建不丢数据。

## 文档

- [数据库设计说明](docs/03-数据库设计说明.md)：表结构、字段、索引与约束
- [接口文档](docs/04-接口文档.md)：全部接口、请求/响应结构、状态枚举、权限边界

## 关键设计约定

- 无手机号注册、无微信授权、无在线支付；预约与收费全部走站内流程。
- 金额一律用整数分存储，前端格式化为元。
- 预约提交后为「待确认」，牙医/前台确认后生效；前台代约直接「已确认」。
- 患者线上取消需提前 1 小时，前台不受限。
- 高风险方案（根管/正畸/种植/复杂拔牙）患者确认前必须勾选知情同意。
- 数据范围：患者本人、牙医本人、前台本店、管理者全连锁，**服务端强制校验**，前端只做入口隐藏。
- 排班模板（周固定规则）与值班表（按日期实例化）分离；请假/调班走申请审批，通过后自动改值班表并取消受影响预约、通知患者。

## 已知范围限制

- 不接微信支付，收费由前台确认线下收款。
- 通知只有站内消息 + tabBar 角标，未接入订阅消息。
- 医疗类小程序正式发布需要资质，本项目以**体验版**形式演示。
