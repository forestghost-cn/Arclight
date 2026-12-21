# Arclight 代码审计报告

- 审计对象：`/workspace`（NestJS 11 API + Next.js 15 管理端 + PostgreSQL / PGlite + Redis / 内存降级）
- 审计日期：2026-12-21
- 代码规模：API 60 个 TypeScript 文件约 5.7k 行；管理端 31 个文件约 10.6k 行
- 审计方式：人工通读 + 机械校验脚本（i18n key 覆盖率、词典冲突检测、TS 严格模式检查）+ 运行时接口验证
- 结论：无 SQL 注入、无 `dangerouslySetInnerHTML`、所有写接口均有角色守卫；主要风险集中在密钥/默认凭据、只读接口的角色缺口、缺少事务、缓存与队列降级路径、以及表单可访问性。

## 1. 总体结论

| 维度 | 结论 |
| --- | --- |
| 认证与会话 | Cookie 为 `httpOnly + sameSite=lax`，每次请求回查账号状态，角色变更即时生效；修复了默认 JWT 密钥、登录限流绕过、密码策略不一致 |
| 授权 | 全局 `JwtAuthGuard` + `RolesGuard`，写操作均声明 `@Roles`；补齐了 `/api/users`、`/api/system/status` 的角色守卫 |
| 输入校验 | `ValidationPipe(whitelist, transform)` 生效；补齐了字符串长度上限、搜索词截断、分页上限 |
| SQL | 全部参数化，排序字段走白名单映射；修复了客户列表聚合的笛卡尔积导致金额翻倍 |
| 数据一致性 | 新增驱动无关的事务封装，订单流转改为「状态 CAS + 事件写入 + 库存扣减」同事务 |
| 缓存与队列 | 内存降级路径增加容量上限与淘汰；队列失败任务支持最多 3 次重试 |
| 前端 | 修复批量删除无确认、登录错误提示被覆盖、价格输入丢小数、表单标签未关联、对话框无焦点管理、弱对比度等 |
| 多语言 | 英文为 key、默认英文、可切换中文；词典 675 个 key 无冲突，886 处调用全部命中 |

## 2. 发现清单（API）

| ID | 级别 | 标题 | 证据（文件:行号） | 状态 |
| --- | --- | --- | --- | --- |
| C1 | Critical | JWT 密钥存在硬编码默认值 | `apps/api/src/config.ts:24` | 已修复 |
| C2 | Critical | 生产默认写入演示超管弱口令 | `apps/api/src/db/seed.ts:301-312`、`config.ts:25` | 已修复 |
| H1 | High | 订单流转无事务、无状态 CAS | `apps/api/src/orders/orders.service.ts:247-258` | 已修复 |
| H2 | High | 客户列表聚合被 JOIN 放大（金额翻倍） | `apps/api/src/customers/customers.service.ts:36-51` | 已修复 |
| H3 | High | `GET /api/users` 未声明角色，viewer 可枚举管理员 | `apps/api/src/settings/settings.controller.ts:141-144` | 已修复 |
| H4 | High | `GET /api/system/status` 未声明角色，泄露运行时与队列 payload | `apps/api/src/settings/settings.controller.ts:180-183` | 已修复 |
| H5 | High | 数据库 TLS 校验被强制关闭，`verify-full` 静默降级 | `apps/api/src/db/db.service.ts:21-26` | 已修复 |
| H6 | High | 登录限流仅按 IP，无账户级限制 | `apps/api/src/auth/auth.service.ts:43` | 已修复 |
| H7 | High | 会话不可撤销，登出仅清 Cookie | `apps/api/src/auth/auth.controller.ts:41-47` | 待处理（需新增 token 版本列，见 §4） |
| M1 | Medium | `withClient` 在 PGlite 下抛错，默认部署无事务能力 | `apps/api/src/db/db.service.ts:87-89` | 已修复 |
| M2 | Medium | 多写路径缺事务（客户+地址、商品+变体） | `customers.service.ts:144-164`、`catalog.service.ts:186-225` | 部分修复（facets/taxes 仍为多次独立写入） |
| M3 | Medium | 内存缓存与队列容器无上限 | `apps/api/src/infra/redis.service.ts:21-22` | 已修复 |
| M4 | Medium | 队列无重试，失败即丢弃 | `apps/api/src/infra/queue.service.ts:43-69` | 部分修复（已加 3 次重试；进程重启仍在途任务不恢复） |
| M5 | Medium | 数据库原始异常直接回显客户端 | `apps/api/src/catalog/catalog.service.ts:201-203` | 已修复 |
| M6 | Medium | 无全局异常过滤器/访问日志，bootstrap 异常未捕获 | `apps/api/src/main.ts:12-15,52` | 部分修复（已捕获启动异常；访问日志待补） |
| M7 | Medium | `/api/health` 公开且回显内部状态，DB 故障仍 200 | `apps/api/src/app.controller.ts:13-23` | 已修复 |
| M8 | Medium | 促销列表全表拉取并重复 map 4 次 | `apps/api/src/promotions/promotions.service.ts:135-161` | 部分修复（映射合并为一次；未改分页契约） |
| M9 | Medium | 订单列表每请求 3 条查询含全表 GROUP BY，无缓存 | `apps/api/src/orders/orders.service.ts:120-137` | 待处理 |
| M10 | Medium | 资产列表逐行子查询，关键列缺索引 | `assets.service.ts:56-60`、`db/schema.ts:224-238` | 部分修复（已补 5 个索引；子查询未改预聚合） |
| M11 | Medium | 订单流转不调整库存 | `apps/api/src/orders/orders.service.ts:247-251` | 已修复 |
| M12 | Medium | 查询参数零校验，搜索词无长度上限 | `orders.controller.ts:21`、`common/http.ts` | 部分修复（新增 `searchTerm()` 与分页上限；未建 Query DTO） |
| M13 | Medium | `scryptSync` 阻塞事件循环，密码无长度上限 | `apps/api/src/auth/password.ts:5-17` | 部分修复（已加 `@MaxLength(128)`；哈希仍为同步） |
| L1 | Low | 登录密码策略 4 位与建号 8 位不一致 | `auth/auth.controller.ts:14` | 已修复 |
| L2 | Low | `jwt.verify` 未固定 algorithms | `apps/api/src/auth/auth.service.ts:75` | 已修复 |
| L3 | Low | 写路径存在串行 INSERT 循环 | `catalog.service.ts:206-219`、`facets.service.ts:119-147` | 待处理 |
| L4 | Low | schema 用 `split(';')` 拆分执行 | `apps/api/src/db/db.service.ts:58-63` | 待处理 |
| L5 | Low | 分页 `page` 无上限，深翻页成本线性增长 | `apps/api/src/common/http.ts:27-29` | 已修复（上限 1000） |
| L6 | Low | `channel.productCount` 取全站商品总数 | `settings.service.ts:130` | 待处理 |

## 3. 发现清单（管理端）

| ID | 级别 | 标题 | 证据（文件:行号） | 状态 |
| --- | --- | --- | --- | --- |
| A1 | High | 批量删除无二次确认，勾选跨筛选/分页残留 | `app/products/page.tsx:901` | 已修复 |
| A2 | High | 登录失败提示被全局 401 拦截器覆盖 | `lib/api.ts:36-41` | 已修复 |
| A3 | High | 变体价格/库存用派生值 + 取整回显，小数点被吞 | `app/products/page.tsx:528-548` | 已修复 |
| A4 | Medium | 71 处 `<Field>` 仅 2 处传 `htmlFor`，标签未关联控件 | `components/ui.tsx:145-149` | 已修复（`useId` 自动关联 + `aria-describedby` + `role="alert"`） |
| A5 | Medium | Modal/Drawer 无初始焦点、无焦点陷阱、关闭不恢复焦点 | `components/ui.tsx:544-652` | 已修复 |
| A6 | Medium | `text-faint` 对比度约 2.6:1 却用于 10.5px 说明文字 | `app/globals.css:9-10` | 已修复（faint 4.46:1、muted 5.9:1） |
| A7 | Medium | 列表整行 `onClick` 无键盘入口 | `products:950`、`orders:498`、`customers:299` | 待处理 |
| A8 | Medium | 邀请管理员时临时密码为明文输入框 | `app/settings/page.tsx:261-263` | 已修复 |
| A9 | Medium | 演示账号密码硬编码在组件与页面 | `app/login/page.tsx:35-36,188` | 已接受（演示项目，见 §4） |
| A10 | Medium | `money()` 默认 USD，8 处调用忽略渠道币种 | `lib/format.ts:12`、`customers:73` 等 | 待处理 |
| A11 | Medium | 未保存修改在关闭抽屉/切换 Tab 时静默丢弃 | `settings/page.tsx:879-895` | 待处理 |
| A12 | Medium | 首屏固定英文：`<html lang="en">` + SSR 快照 `'en'` | `app/layout.tsx:12`、`lib/i18n.tsx:29` | 待处理（切换后正确，首帧回退英文） |
| A13 | Medium | 3 处硬编码英文 | `components/charts.tsx:212`、`lib/toast.tsx:75`、`shipping:70` | 已修复 |
| A14 | Medium | viewer 仍显示写操作入口，点击才 403 | `products:840`、`customers:254` | 待处理 |
| A15 | Medium | 商品详情保存后表单不回填服务端结果 | `products/page.tsx:264-276` | 待处理 |
| A16 | Medium | 无 `error.tsx`；日期格式化对非法值无防护 | `app/`、`lib/format.ts:34-41` | 已修复 |
| A17 | Medium | 模态表单未使用 `<form>`，回车不提交 | 全仓仅 2 处 `<form>` | 待处理 |
| A18 | Low | 设置页重复请求 `/users`，详情页仍拉列表 | `settings:871`、`products:737` | 待处理 |
| A19 | Low | `useApi` 无 AbortController，切换筛选短暂展示旧数据 | `lib/api.ts:69-91` | 已修复 |
| A20 | Low | `api<T>` 直接 `payload as T` | `lib/api.ts:26-34` | 待处理 |
| A21 | Low | i18n 词典重复 key 与静默覆盖 | `lib/i18n/messages/index.ts` | 已修复（675 key，冲突 0） |
| A22 | Low | 支付/履约状态枚举原样展示 | `orders/page.tsx:118-119` 等 5 处 | 已修复（`paymentLabel` / `fulfillmentLabel`） |
| A23 | Low | `<Link>` 内嵌 `<Button>`、裸 `<a>` 全页刷新 | `app/page.tsx:108`、`collections:171` | 待处理 |
| A24 | Low | 单组件过长（products 1083 行、settings 913 行） | 同上 | 待处理 |
| A25 | Low | 低库存阈值硬编码 8，与服务端设置脱节 | `products:992`、`dashboard:298` | 待处理 |
| A26 | Low | Tabs 缺 `role="tablist"/tab`，分页缺 `aria-current` | `components/ui.tsx:344-386` | 部分修复（Tabs 已补角色） |
| A27 | Low | `SearchInput` 无 `aria-label` | `components/ui.tsx:734-742` | 已修复 |
| A28 | Low | 图片 URL 直接渲染，无协议白名单 | `assets:289`、`products:52` | 待处理 |
| A29 | Low | 促销日期按本地时区拼 `T00:00:00` | `promotions/page.tsx:150-151` | 待处理 |
| A30 | Low | `Number(id)` 未校验；构建期 ESLint 关闭 | `products:811` 等、`next.config.ts:7` | 待处理 |

## 4. 修复明细

### 4.1 密钥与默认凭据（C1 / C2）

`config.ts` 现在在生产环境缺失或过短的 `JWT_SECRET` 时直接抛错并阻止启动；开发环境保留可预测的本地密钥。演示数据播种默认值改为「开发环境开、生产环境关」，只有显式 `SEED_DEMO_DATA=true` 时才写入演示账号。

```ts
const jwtSecret = (process.env.JWT_SECRET || '').trim() || (isProd ? '' : DEV_JWT_SECRET);
if (!jwtSecret) throw new Error('JWT_SECRET must be set in production...');
if (isProd && jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters...');
seedDemoData: bool(process.env.SEED_DEMO_DATA, !isProd),
```

> 升级提示：既有部署必须显式提供 `JWT_SECRET`（≥32 字符）与 `SEED_DEMO_DATA=true`，否则生产启动失败或不播种。

### 4.2 订单流转（H1 / M11 / M1）

新增驱动无关事务封装 `DbService.transaction(run)`：PostgreSQL 使用连接池 `BEGIN/COMMIT`，PGlite 使用其原生 `transaction()`。订单流转改为：

1. `UPDATE shop_order ... WHERE id = $5 AND state = $6 RETURNING id`（乐观并发控制，状态已变则返回 400）；
2. 同事务写入 `order_event`；
3. 下单时按 `order_line` 扣减 `product_variant.stock_on_hand`（下限 0），取消已下单订单时回补。

### 4.3 客户列表聚合（H2）

订单聚合与分组聚合改为两个独立子查询后再 LEFT JOIN，消除 `订单数 × 分组数` 的笛卡尔积。验证：客户 `elena.petrova6@example.com`（4 单、2 组）列表与详情均为 `229500` 分，修复前列表会翻倍。

### 4.4 授权与探测端点（H3 / H4 / M7）

- `GET /api/users`、`GET /api/system/status` 增加 `@Roles('admin')`；实测 viewer 返回 403，admin 返回 200。
- `/api/health` 只返回 `{status, timestamp}`，数据库不可用时抛 503；详细诊断保留在受保护的 `/api/system/status`。

### 4.5 登录与密码（H6 / L1 / L2 / M13）

- 限流改为 IP（12 次 / 5 分钟）与账号（8 次 / 5 分钟）双桶；
- 登录 DTO 与建号统一为 8–128 字符；
- `jwt.verify` 固定 `algorithms: ['HS256']`。

### 4.6 数据库与索引（H5 / M10）

- `sslmode=require` 保持「加密不校验」，`verify-ca` / `verify-full` 保留证书校验；
- 新增索引：`order_event(created_at DESC)`、`customer(created_at DESC)`、`customer_group_member(group_id)`、`product(featured_asset)`、`asset(source_url)`。

### 4.7 缓存、队列与错误处理（M3 / M4 / M5 / M6）

- 内存存储上限 5000 键，超限先清理过期键再按插入顺序淘汰；`lpop` 清空列表后删除键；
- 队列失败任务最多重试 3 次（`attempts` 记录在任务体，日志标注第几次）；
- 商品创建按 `23505` / `23503` 映射为 409 / 400，不再回显原始 SQL 错误；
- 启动异常被捕获并记录，进程以非 0 退出。

### 4.8 静态资源与 SPA 回退（审计中新增发现 F1）

验证时发现：缺失的 `_next/static` chunk 被 SPA 回退以 `200 text/html` 返回，浏览器执行 HTML 触发 `SyntaxError`，整页白屏；同时 `index.html` 被缓存 1 小时，重新构建后仍指向旧 chunk。

修复（`apps/api/src/main.ts`）：

- `/_next/` 及带扩展名的路径缺失时返回 404，不再回退；
- 带哈希的 `_next/static` 资源 `immutable` 长缓存，其余静态文件与 SPA 回退统一 `Cache-Control: no-cache`。

### 4.9 管理端交互（A1 / A2 / A3 / A4 / A5 / A6 / A8 / A13 / A16 / A19 / A21 / A22 / A26 / A27）

| 项 | 修复内容 |
| --- | --- |
| A1 | 批量删除接入确认弹窗；切换筛选、排序、分页时清空勾选 |
| A2 | 401 拦截器区分 `/login`：登录页展示服务端原因（如 `Incorrect email or password`），其余路径才跳转会话过期 |
| A3 | 新增 `NumberInput`（本地字符串草稿 + 失焦解析），价格/库存不再被取整吞掉小数 |
| A4 | `Field` 使用 `useId()` 自动生成控件 id，注入 `aria-describedby` / `aria-invalid`，错误文案加 `role="alert"` |
| A5 | Modal/Drawer 统一 `useDialogFocus`：打开即聚焦、Tab 循环、关闭恢复原焦点、锁定背景滚动 |
| A6 | `--color-faint` 提至 `#6d788a`（4.46:1）、`--color-muted` 提至 `#5a6577`（5.9:1） |
| A8 | 临时密码改为 `type="password"` 并关闭自动填充 |
| A13 | 环形图 `orders` 文案、通知关闭按钮 `aria-label`、默认配送时效接入词典 |
| A16 | 新增 `app/error.tsx` 错误边界；日期格式化对非法输入返回 `—` |
| A19 | `useApi` 增加 `AbortController`，查询条件变化时清空旧数据（refetch 保留当前数据） |
| A21 | 统一冲突词条（`Active`/`Disabled`/`Groups`/`Order`/`Product`/`Enabled`），冲突检测为 0 |
| A22 | 支付/履约状态走 `paymentLabel` / `fulfillmentLabel`，与订单状态一致 |
| A26/A27 | Tabs 增加 `role="tablist"` / `role="tab"` / `aria-selected`；搜索框增加 `aria-label` |

## 5. 未修复项与后续计划

| 项 | 原因 | 建议 |
| --- | --- | --- |
| H7 会话撤销 | 需改动 `admin_user` 表结构并为已有部署迁移 | 增加 `token_version` 列，写入 JWT 并在 `verifyToken` 比对；登出与改密自增 |
| M2 剩余写路径 | facets / taxes 的多次写入需要重排为批量 SQL | 统一包进 `transaction()`，批量 `INSERT ... VALUES` |
| M4 在途任务恢复 | 需要 `processing` 列表或 `BRPOPLPUSH` 语义 | 引入延迟重试队列 + 启动时回收超时任务 |
| M6 访问日志 | 需引入 request-id 与日志中间件 | 增加 `AllExceptionsFilter`（统一错误结构）与请求日志 |
| M8/M9 列表性能 | 促销分页会改变前端契约，订单统计需缓存策略 | 下推过滤到 SQL + 版本化缓存 `orders` scope |
| A7 行级键盘可达 | 需逐页改造首列为链接 | `<tr role="link" tabIndex={0} onKeyDown>` 或首列 `<Link>` |
| A10 币种 | 客户/促销接口未返回渠道币种 | 接口补 `currency` 字段，前端传入 `money()` 第二参 |
| A11/A15 表单状态 | 涉及表单状态提升与脏检查，改动面较大 | 抽屉关闭前脏检查确认；详情页以 `updatedAt` 触发回填 |
| A14 角色门禁 | 需要在各页读取 `useAuth().user.role` | 抽 `useCan('admin')`，隐藏/禁用写操作入口 |
| A17 `<form>` 语义 | 全站模态需要结构性调整 | 模态内容包 `<form onSubmit>`，提交按钮 `type="submit"` |
| A25 库存阈值 | 需要全局设置下发到列表页 | 从 `/api/global-settings` 读取 `outOfStockThreshold` |
| A28 图片 URL | 需要协议/域名白名单策略 | 入库前校验 `http(s)` 协议，前端占位图兜底 |
| A9 演示凭据 | 演示站点需要可直接体验 | 生产构建时通过环境变量注入或移除页面提示 |

## 6. 验证记录

| 验证项 | 方法 | 结果 |
| --- | --- | --- |
| 类型检查 | `npx tsc -p apps/api/tsconfig.json --noEmit`、`... apps/admin/tsconfig.json --noEmit` | 均通过 |
| 构建 | `npm run build:api`、`npm run build:admin` | 通过，15 个静态路由导出成功 |
| 登录 | `POST /api/auth/login` 正确/错误密码 | 200 / 401 且返回 `Incorrect email or password` |
| 授权 | viewer 访问 `/api/users`；admin 访问 `/api/users`、`/api/system/status` | 403 / 200 / 200 |
| 事务 | `POST /api/orders/115/transitions`（authorizePayment） | 201，状态 `PaymentAuthorized`，事件已写入 |
| 聚合 | 客户列表 vs 客户详情 | 均为 4 单 / 229500 分 |
| 健康检查 | `GET /api/health` | 200 `{"status":"ok"}` |
| 静态资源 | 缺失 chunk / 首页缓存头 | 404 `text/plain`；`Cache-Control: no-cache` |
| 多语言 | 浏览器切换 EN/中文 | 登录页、仪表盘、侧边栏均正确切换 |
| 交互 | 错误密码提示、批量删除确认、价格输入 `12.5` | 全部通过 |
| 词典 | key 覆盖率脚本 + 冲突检测 | 886 处调用全部命中，675 key，冲突 0 |
