# Arclight Commerce Admin

一个独立实现的电商运营后台：NestJS 11 提供 API 与管理端静态托管，Next.js 15 构建管理界面，默认使用嵌入式 PGlite（可切换 PostgreSQL），缓存可选用 Redis，后台任务落库持久化。

> An independent commerce operations console. Not affiliated with, endorsed by, or containing code from Vendure GmbH.

## 功能

| 模块 | 能力 |
| --- | --- |
| 仪表盘 | 净收入/订单/新客户/客单价指标与环比、收入趋势、订单状态分布、最近订单、热销商品、低库存、审计动态 |
| 商品 | 列表搜索/筛选/排序/分页、批量启停与删除、商品详情（基础信息、变体、属性、自定义字段、多语言译文、媒体）、SKU 唯一性校验 |
| 属性 / 集合 / 资源库 | 商品筛选属性与可选值、多级嵌套集合与商品多集合归属、属性/集合多语言译文、图片 URL 资源登记与引用统计 |
| 订单 | 状态标签页与计数、搜索、新建订单抽屉（客户/多行商品/配送/支付/优惠码）、改单重算、状态流转、履约单（部分发货、承运商与单号）、退款单、库存扣减与回补、事件时间线 |
| 通知邮件 | 订单流转生成交易邮件出站记录，状态筛选、正文预览、重发；支持 SMTP 投递（未配置时模拟发送）；含管理员邀请模板 |
| 促销 | 条件（最低金额/包含商品/客户分组/属性）与动作（整单百分比、整单固定、行固定、免运费）、优先级的计价引擎，下单时命中并可解释 |
| 客户 | 搜索、分组筛选、累计订单与消费、客户档案抽屉、地址、最近订单、新建客户 |
| 客户分组 | 分组维护与成员增删 |
| 配置 | 配送方式、支付方式、税费（分类 + 税率）、全局设置、多渠道（数据隔离/切换器/删除保护）、自定义字段、Webhook 端点与投递记录 |
| 插件 | 插件清单声明化（权限/依赖/路由/导航/任务/配置 schema）、安装校验依赖、插件配置、导航由接口下发 |
| 系统 | 管理员与角色、API 密钥（`x-api-key`，权限点/过期/限流）、迁移版本、失败任务重试、运行时/数据库/缓存/队列诊断 |
| 对外接口 | 公开只读 `storefront` API（商品/集合/属性/库存状态，独立限流与缓存）、购物车、结算下单、支付回调（HMAC 签名 + 事件幂等） |

- 多渠道：商品、价格、订单、税率与配送方式按渠道隔离，`x-channel-code` / `?channel=` 指定渠道，侧边栏可切换；默认渠道行为与单渠道安装一致
- 多语言内容：商品、集合、属性支持人工译文（`?language=` 读取、缺译文回退默认语言），订单与客户不翻译
- 自定义字段：商品/客户动态表单（文本/数字/布尔/单选），支持必填、选项校验与公开字段只读输出；需要筛选的属性请使用 facet
- 公开店铺接口：`/api/storefront/*` 无需登录，仅输出公开字段；商品/集合/属性响应带 `X-Arclight-Cache`，独立 IP+渠道限流；购物车与结算复用订单域计价，订单直接出现在后台；支付回调走 HMAC-SHA256 签名与 `payment_event` 事件幂等
- 多语言：默认英文，右上角可切换中文，选择持久化在 `localStorage`
- 鉴权：Cookie 会话 + JWT（`httpOnly`、`sameSite=lax`）、角色 `superadmin / admin / viewer`
- 审计友好：订单流转写入 `order_event`，管理端展示可追溯时间线

## 技术栈

- 后端：NestJS 11、`class-validator`、`pg` / `@electric-sql/pglite`、`ioredis`、`jsonwebtoken`、`nodemailer`
- 前端：Next.js 15（App Router，`output: 'export'` 静态导出）、React 19、Tailwind CSS 4
- 运行形态：单进程。Nest 同时提供 `/api/*` 与 `apps/admin/out` 静态站点（构建时复制到 `apps/api/dist/public`）

## 快速开始

```bash
npm ci
npm run build      # 编译 API + 导出管理端并复制到 apps/api/dist/public
npm start          # http://localhost:3001
```

开发模式：

```bash
npm run dev        # API watch + Next dev（管理端 3000，API 3001）
npm run dev:api
npm run dev:admin
```

默认使用嵌入式 PGlite（开发数据目录 `./.data/pgdata`），首次启动自动建表；`SEED_DEMO_DATA` 在开发环境默认开启，会写入演示商品、订单、客户与配置。

演示账号（仅演示数据存在时有效）：

| 账号 | 密码 | 角色 |
| --- | --- | --- |
| `admin@arclight.dev` | `admin1234` | superadmin |
| `ops@arclight.dev` | `admin1234` | admin |
| `analyst@arclight.dev` | `admin1234` | viewer |

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3001` | HTTP 端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `NODE_ENV` | `development` | `production` 启用安全默认值 |
| `JWT_SECRET` | 仅开发有默认值 | **生产必填**，≥ 32 字符，缺失则拒绝启动 |
| `DATABASE_URL` | 空 | 为空时使用 PGlite，例如 `postgres://user:pass@host:5432/db?sslmode=require` |
| `PGLITE_DIR` | 生产 `/tmp/arclight/pgdata`，开发 `./.data/pgdata` | PGlite 数据目录 |
| `REDIS_URL` | 空 | 为空时使用进程内缓存；任务队列始终落库，不依赖 Redis |
| `SEED_DEMO_DATA` | 开发 `true`，生产 `false` | 是否写入演示数据 |
| `SLOW_QUERY_MS` | `400` | 超过该耗时的 SQL 会写 warn 日志 |
| `SMTP_HOST` | 空 | 为空时邮件记录为「模拟发送」 |
| `SMTP_PORT` | `587` | SMTP 端口 |
| `SMTP_SECURE` | `false` | `true` 使用 TLS |
| `SMTP_USER` / `SMTP_PASS` | 空 | SMTP 认证凭据 |
| `SMTP_FROM` | `Arclight Store <no-reply@arclight.dev>` | 发件人 |
| `ADMIN_DIST` | `apps/api/dist/public` | 管理端静态目录 |
| `CORS_ORIGINS` | `http://localhost:3000` | 允许的跨域来源，逗号分隔 |
| `COOKIE_SECURE` | 生产 `true` | 会话 Cookie 是否仅 HTTPS |
| `STOREFRONT_RATE_LIMIT_PER_MINUTE` | `120` | 公开店铺接口每 IP+渠道每分钟请求上限，`0` 关闭限流 |
| `STOREFRONT_CACHE_TTL` | `30` | 店铺只读接口缓存秒数 |
| `STOREFRONT_PAYMENT_SECRET` | 开发有默认值，生产为空 | 支付回调 HMAC 密钥；生产留空时回调接口返回 503 |

生产启动示例：

```bash
NODE_ENV=production \
JWT_SECRET="$(openssl rand -hex 32)" \
SEED_DEMO_DATA=true \
PORT=3001 \
node apps/api/dist/main.js
```

## 目录结构

```
apps/api/src/
  auth/           登录、会话、守卫、密码哈希
  common/         分页/搜索/时间等 HTTP 工具与装饰器
  catalog/        商品与变体
  facets/ collections/ assets/
  orders/         订单、状态机、履约、退款、事件、库存
  storefront/     公开店铺 API：目录只读、购物车、结算、支付回调
  pricing/        促销条件/动作与订单计价
  notifications/  交易邮件出站箱（模板、SMTP 投递、重发）
  webhooks/       Webhook 端点、HMAC 签名与投递记录
  api-keys/       API 密钥签发、权限点、过期与限流
  promotions/ customers/ customer-groups/
  shipping/ payments/ taxes/
  settings/       管理员、渠道、角色、全局设置、系统诊断
  dashboard/
  infra/          缓存、持久化任务队列
  db/             迁移注册表、schema、seed、数据库服务（PostgreSQL / PGlite）
apps/admin/
  app/            路由页面（App Router，'use client'）
  components/     AppShell、UI 组件、图标、图表
  lib/            API 客户端、鉴权、i18n、格式化、类型
docs/             操作手册、插件开发指引、代码审计报告
scripts/          管理端产物复制脚本
```

## 文档

- [操作手册](docs/operations-guide.md)：安装、环境变量、逐模块操作、部署与故障排查
- [插件开发指引](docs/plugin-development-guide.md)：新增业务模块的完整路径（数据层 → API → 管理端 → 多语言 → 验证 → 部署）
- [Vendure 偏离检查报告](docs/vendure-alignment-report.md)：与 Vendure 源码的能力矩阵、差距清单与文档核对
- [代码审计报告](docs/code-audit-report.md)：60 项发现（含级别、证据行号、修复状态）与验证记录

## 安全说明

- 生产环境缺少 `JWT_SECRET` 会直接阻止启动；演示播种需显式开启
- 写接口均受角色守卫保护，只读账号无法执行变更
- `/api/storefront/*` 为公开接口，只返回公开字段；不暴露成本、内部备注或精确库存，也不复用后台守卫与限流桶
- 订单流转使用状态乐观锁与事务，避免重复结算/发货与库存错账
- 静态资源缺失返回 404，HTML 使用 `no-cache`，避免构建更新后的白屏
- 数据库口令与密钥请通过环境变量注入，不要提交到仓库

## 许可

本仓库为独立实现，仅用于演示与学习。项目名称与界面不包含第三方受版权保护的源码。
