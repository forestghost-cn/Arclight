# Arclight 操作手册

本手册面向部署与日常使用 Arclight 管理端的运营、运维人员。内容覆盖环境准备、启动、各模块操作、多语言切换、部署与故障排查。

- 技术栈：NestJS 11（API）+ Next.js 15（管理端静态导出）+ PostgreSQL 或内置 PGlite + Redis（可选）
- 单进程形态：Nest 同时提供 `/api/*` 与管理端静态站点，默认端口 `3001`

---

## 1. 安装与启动

### 1.1 环境要求

| 依赖 | 版本 | 说明 |
| --- | --- | --- |
| Node.js | ≥ 20 | 生产运行与构建都需要 |
| npm | ≥ 10 | 使用仓库内 `package-lock.json` |
| PostgreSQL | 可选 | 不配置时自动使用嵌入式 PGlite |
| Redis | 可选 | 不配置时使用进程内缓存与队列 |

### 1.2 本地启动

```bash
npm ci
npm run build          # 编译 API + 导出管理端并复制到 apps/api/dist/public
npm start              # 启动 http://localhost:3001
```

开发模式（API 与前端热更新）：

```bash
npm run dev            # tsc watch + node --watch + next dev
npm run dev:api        # 只跑 API
npm run dev:admin      # 只跑管理端（3000 端口，API 走 3001）
```

### 1.3 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3001` | HTTP 监听端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `NODE_ENV` | `development` | `production` 时启用安全默认值 |
| `JWT_SECRET` | 仅开发有默认值 | **生产必须设置**，≥ 32 字符，缺失会拒绝启动 |
| `DATABASE_URL` | 空 | 例如 `postgres://user:pass@host:5432/db?sslmode=require`；留空用 PGlite |
| `PGLITE_DIR` | 生产 `/tmp/arclight/pgdata`，开发 `./.data/pgdata` | PGlite 数据目录 |
| `REDIS_URL` | 空 | 留空时使用进程内缓存；任务队列落库，不依赖 Redis |
| `SEED_DEMO_DATA` | 开发 `true`，生产 `false` | 是否写入演示数据与演示账号 |
| `SLOW_QUERY_MS` | `400` | 慢查询日志阈值（毫秒） |
| `SMTP_HOST` | 空 | SMTP 主机；留空时邮件为模拟发送 |
| `SMTP_PORT` | `587` | SMTP 端口 |
| `SMTP_SECURE` | `false` | `true` 时使用 TLS |
| `SMTP_USER` / `SMTP_PASS` | 空 | SMTP 认证凭据 |
| `SMTP_FROM` | `Arclight Store <no-reply@arclight.dev>` | 发件人 |
| `ADMIN_DIST` | `apps/api/dist/public` | 管理端静态文件目录 |
| `CORS_ORIGINS` | `http://localhost:3000` | 允许的跨域来源，逗号分隔 |
| `COOKIE_SECURE` | 生产 `true` | 会话 Cookie 是否仅 HTTPS |
| `STOREFRONT_RATE_LIMIT_PER_MINUTE` | `120` | 公开店铺接口每 IP+渠道每分钟上限，`0` 关闭 |
| `STOREFRONT_CACHE_TTL` | `30` | 店铺只读接口缓存秒数 |
| `STOREFRONT_PAYMENT_SECRET` | 开发有默认值，生产为空 | 支付回调 HMAC 密钥；生产留空时回调返回 503 |

生成密钥：

```bash
openssl rand -hex 32
```

### 1.4 数据库初始化

启动时按 `apps/api/src/db/migrations.ts` 的注册表顺序执行迁移，已执行版本记录在 `schema_migration`（版本、名称、执行时间），因此重复启动不会重放。空库会依次执行 `001_init` 到最新版本；旧库首次升级只登记基线版本，随后补跑新增迁移。迁移整段执行（PGlite 用 `exec`，PostgreSQL 用 `query`），不再依赖 `split(';')`。

当 `SEED_DEMO_DATA=true` 时，会在服务监听后于后台写入演示数据（商品、订单、客户、渠道、支付/配送/税率等），因此冷启动不会阻塞健康检查。插件目录不再由种子写入，而是每次启动按 `apps/api/src/plugins/manifests.ts` 同步元数据（不会覆盖运营人员改过的安装/启用状态）。

回滚：每个迁移都带 `downSql`，需要在维护窗口手工执行；系统不做自动回滚。

---

## 2. 登录与语言

1. 打开 `http://<host>:<port>/`，未登录会跳转 `/login/`。
2. 演示环境默认账号：`admin@arclight.dev` / `admin1234`（superadmin）。另有 `ops@arclight.dev`（admin）与 `analyst@arclight.dev`（viewer），密码相同。
3. 右上角语言按钮（显示 `EN` / `中`）可在英文与中文之间切换，选择会保存在浏览器 `localStorage`，刷新后保持。默认英文。

角色权限：

| 角色 | 权限 |
| --- | --- |
| superadmin | 全部模块，含管理员与系统页 |
| admin | 商品、订单、客户、营销与配置的读写，不能改管理员角色 |
| viewer | 只读；写操作会返回 403 |

---

## 3. 模块操作

### 3.1 仪表盘

- 顶部时间范围切换（近 7 / 30 / 90 天）影响全部指标。
- 指标卡：净收入、订单数、新客户、客单价，均带环比与迷你趋势线。
- 图表：收入折线（已支付订单）、订单状态环形图、最近订单、热销商品、低库存（≤ 8 件）、审计动态。
- 右上「查看订单」跳转订单列表。

### 3.2 商品（Products）

- 列表：搜索（名称/SKU）、按集合筛选、按启用状态筛选、排序；支持分页、行内启停、批量启用/停用/删除（删除需确认，切换筛选或翻页会清空勾选）。
- 新建：填写名称、自动生成 SKU、价格、库存后可继续在详情中补齐变体、属性与图片。
- 详情页标签：
  - **详情**：名称、slug、描述、集合（可多选）、启用开关、精选图片。
  - **变体**：逐行维护名称、SKU、价格、库存与启用；至少保留一个变体。
  - **属性（Facets）**：勾选属性值，用于前台筛选。
  - **自定义字段**：按设置页定义动态生成表单，与商品一起保存；公开字段会出现在只读接口中。
  - **Translations**：选择 ZH / EN 维护译文，未填字段回退默认语言。
  - **媒体**：从资源库选择图片作为商品主图。
- 集合是**多对多**关系：一个商品可同时属于多个集合，列表中会显示全部集合标签；`product.collection_id` 仅保留第一个集合以兼容旧数据。
- 保存失败时错误会以 toast 展示（SKU 重复会提示唯一性冲突）。

### 3.3 属性（Facets）

- 新建属性（如 Color/Material），在详情中添加可选值并维护 code。
- 删除属性会连带删除其属性值，并从商品上解除绑定。
- 编辑弹窗内可按语言维护属性名称、slug 与描述，读取时按 `?language=` 回退默认语言。属性值本身暂不翻译。

### 3.4 集合（Collections）

- 集合支持**多级嵌套**：在「上级集合」中选择父级即可构成层级，列表按 `父 / 子` 路径展开并缩进显示，同时给出子集合数量。
- 新建子集合：行内「＋」按钮会预填当前行作为上级集合。
- 父级下拉会排除自身与其所有后代，接口同样会拒绝自环与循环（400）。
- 删除集合不会删除商品；其子集合会上移一级成为顶级集合，商品的该集合归属会被清除。
- 集合编辑弹窗支持按语言维护名称、slug 与描述。
- 接口：`GET /api/collections` 返回按路径排序的扁平列表（含 `parentId`、`depth`、`path`、`productCount`、`translations`），前端据此渲染树形。

### 3.5 资源库（Assets）

- 以 URL 方式登记图片资源，填写名称、URL、宽度、高度。
- 列表显示被多少商品用作主图，可直接复制 URL 或删除。

### 3.6 订单（Orders）

- 列表：状态标签页（含各状态计数）、搜索订单号/客户邮箱/姓名、分页。
- 新建订单：页头「New order」打开抽屉，选择已有客户或填写邮箱新建客户，添加多行商品（变体 + 数量）、配送方式、支付方式与可选优惠码；金额、折扣、税费与运费由服务端计价后返回。
- 改单：处于「Draft / ArrangingPayment」的订单可「Edit lines」整单重算行项目，促销兑换记录同步重建，事件时间线记录改动。
- 详情抽屉：商品行（含行折扣、已履约/已退款数量）、金额（小计/折扣/运费/税费/合计）、已命中促销、客户信息、收货地址、支付与履约状态、履约单、退款单、操作时间线。
- 状态流转：按「等待付款 → 授权 → 结算」推进；结算后通过「Fulfil items」创建履约单（可部分发货、填写承运商与单号），发货/送达状态由履约单聚合；任意未完结订单可取消。
- 取消已支付订单会自动生成待处理的退款单；取消或改单会回退促销兑换次数。
- 下单（置为「等待付款」）时按订单行扣减库存，取消已下单订单时回补；状态并发变更会提示「订单已变更，请刷新重试」。

接口：

| 方法与路径 | 权限 | 说明 |
| --- | --- | --- |
| `GET /api/orders` | 登录用户 | 列表（`state`、`search`、`page`、`pageSize`） |
| `GET /api/orders/form-options` | 登录用户 | 新建订单所需的客户、变体、配送/支付方式与税率 |
| `POST /api/orders` | admin | 创建订单（客户或邮箱、`lines`、配送/支付、`couponCodes`、地址） |
| `PATCH /api/orders/:id/lines` | admin | 整单替换行项目并重算 |
| `POST /api/orders/:id/transitions` | admin | 状态流转，`{ transition, note? }` |
| `POST /api/orders/:id/fulfillments` | admin | 创建履约单（`lines` 省略时发全部剩余） |
| `PATCH /api/orders/:id/fulfillments/:fulfillmentId` | admin | 标记送达 |
| `POST /api/orders/:id/refunds` | admin | 登记退款（金额不超过已支付余额） |
| `PATCH /api/orders/:id/refunds/:refundId` | admin | 标记已退款或取消退款 |

### 3.7 促销（Promotions）

- 支持百分比或固定金额折扣，可限定整单或指定商品，设置生效/失效时间与使用上限。
- 列表按状态（Active / Scheduled / Expired / Disabled）筛选，可启停、编辑、删除。
- 计价引擎读取 `promotion_condition` / `promotion_action`：条件支持最低金额、包含商品、客户分组、属性值；动作支持整单百分比、整单固定、行固定、免运费，按 `priority` 依次计算并把折扣分摊到行。
- 种子促销带优惠码（`coupon_required`），需在新建订单时填写对应优惠码才会命中；演示数据含 `WELCOME10`（满 50 减 10%）、`SHELL15`（含夹克商品的 15%）、`LAUNCH5`（满 25 减 5 元）。

### 3.8 客户与客户分组

- 客户列表：搜索姓名/邮箱、按分组筛选、查看累计订单与消费额。
- 客户抽屉：档案、地址（默认地址标记）、最近订单、所属分组。
- 新建客户：邮箱必填且唯一；同时填写街道与城市会创建默认地址。
- 客户分组：新建/编辑分组，抽屉内可添加或移除成员。

### 3.9 配送方式（Shipping methods）

- 维护名称、code、计算方式（固定运费 / 免运费 / 按重量）、费率、最低订单额、预计时效、启用状态。
- 免运费时费率输入被禁用。
- 当前运费为配置项：订单金额不随配送方式重算，「按重量」也因变体没有重量字段而只作分类记录。

### 3.10 支付方式（Payment methods）

- 维护名称、code、处理器（如 `stripe-checkout`）、模式（测试/正式）、启用状态。
- 处理器支持 `stripe`、`paypal`、`cod`、`bank-transfer`、`alipay`、`wechat-pay`。

#### 支付宝 / 微信支付插件

插件由一个独立模块提供，不修改核心支付逻辑，入口在「支付方式」页面下方的「支付宝 / 微信支付」区块：

| 能力 | 说明 |
| --- | --- |
| 渠道配置 | 每种渠道可维护 App ID、商户号（mchid/PID）、回调地址、沙箱与启用开关 |
| 脱敏展示 | 列表仅显示 `前 4 位••••后 4 位`，接口不回传完整凭证 |
| 测试支付 | 生成 15 分钟有效的沙箱支付意图，返回二维码内容与签名片段（`HMAC-SHA256`） |
| 模拟结算 | 点击「模拟支付成功」把待支付意图置为已支付；重复结算会被拒绝 |
| 最近记录 | 展示最近 6 笔沙箱支付，可按状态区分待支付/已支付 |

操作流程：

1. 在渠道卡片点击「配置」，填写 App ID、商户号与回调地址，确认沙箱开关为开启，保存。
2. 点击「测试支付」，输入金额（元）与可选订单号，点击「生成二维码」。
3. 复制二维码内容或点击「模拟支付成功」完成闭环，列表会同步刷新。

接口：

| 方法与路径 | 权限 | 说明 |
| --- | --- | --- |
| `GET /api/cn-payments/providers` | 登录用户 | 渠道配置（凭证脱敏）与可用方式数量 |
| `PATCH /api/cn-payments/providers/:provider` | admin | 更新 `appId` / `merchantId` / `notifyUrl` / `sandbox` / `enabled` |
| `GET /api/cn-payments/intents?limit=6` | 登录用户 | 最近的支付意图 |
| `POST /api/cn-payments/intents` | admin | 创建沙箱意图（金额 1 分 ~ 100 万元，15 分钟过期） |
| `POST /api/cn-payments/intents/:id/simulate` | admin | 模拟支付成功 |

限制说明：

- 当前版本只签发沙箱意图，不会访问支付宝/微信的真实网关；`sandbox` 关闭后创建支付会返回 400，提示需要渠道 SDK 与签名证书。
- 凭证保存在 `payment_provider_config` 表，不写入日志；生产环境请通过数据库权限与备份策略保护该表。

### 3.11 税费（Taxes）

- 两个标签页：税分类与税率。
- 税分类可设默认分类；税率绑定分类并填写百分比，并可从固定区域列表中选择适用区域。
- 区域目前仅作记录，税率不会按订单收货地址自动匹配（见 [偏离检查报告](./vendure-alignment-report.md) 第 2.7 节）。

### 3.12 设置（Settings）

| 标签 | 内容 |
| --- | --- |
| 全局设置 | 店铺名称/描述、客服邮箱与电话、默认货币与语言、订单号前缀、库存追踪开关与缺货阈值、是否允许缺货下单 |
| 管理员 | 管理员列表、新建（邮箱 + 角色 + 临时密码 ≥ 8 位）、编辑、禁用、删除；系统始终保留至少一名启用状态的 superadmin |
| 渠道 | 渠道列表（含商品/订单数量与默认标记）、新建、编辑、删除（默认渠道与仍有数据的渠道受保护） |
| 自定义字段 | Product / Customer 字段定义：标签、key、类型（文本/数字/布尔/单选）、必填、公开与选项，可新建/编辑/删除 |
| 角色 | superadmin / admin / viewer 的权限说明（只读） |
| API 密钥 | 为脚本或集成创建只读/读写密钥，显示前缀与最近使用时间，可撤销；明文只在创建时返回一次 |
| 系统 | 数据库驱动与连通性、缓存模式、队列统计、数据量、运行时版本/内存/uptime、队列最近任务 |

#### API 密钥（API keys）

- 入口：设置页「API keys」标签，或侧边栏「配置 → API keys」。
- 创建时选择角色：`Read only`（viewer）或 `Read and write`（admin）；密钥不能是 superadmin。
- 创建时可勾选权限点（`catalog:read`、`orders:write` 等），不勾选则按角色默认值；还可设置过期时间与每分钟请求上限。
- 权限点决定 API 密钥能访问哪些域：只读密钥访问写接口返回 403；过期密钥返回 401；超限返回 429；修改权限立即生效。
- 明文形如 `ak_<48 位十六进制>`，**只在创建弹窗中显示一次**；列表仅展示前 11 个字符。
- 撤销后立即失效（下次请求返回 401），记录保留用于审计。
- 调用方式（二选一，无需 Cookie）：

```bash
curl -H "x-api-key: ak_xxxxxxxx" http://localhost:3001/api/orders
curl -H "Authorization: Bearer ak_xxxxxxxx" http://localhost:3001/api/orders
```

接口：

| 方法与路径 | 权限 | 说明 |
| --- | --- | --- |
| `GET /api/api-keys` | admin | 密钥列表（不含明文与哈希） |
| `GET /api/api-keys/permissions` | admin | 权限点目录与角色默认值 |
| `POST /api/api-keys` | admin | `{"name": "...", "role": "viewer" \| "admin", "permissions": [...], "expiresAt": "...", "rateLimitPerMinute": 60}`，返回 `{ item, secret }` |
| `DELETE /api/api-keys/:id` | admin | 撤销密钥（重复撤销返回 400） |

### 3.13 插件（Plugins）

位于侧边栏「配置 → 插件」，用于查看已注册插件、安装/卸载、启停、查看详情与配置插件自带的功能。

顶部四张统计卡：插件总数（Catalogue）、已安装（Installed）、已启用（Enabled）、可安装（Available）。下方可按「全部 / 已安装 / 可安装」筛选并搜索名称或 key。

| 操作 | 说明 |
| --- | --- |
| 安装（Install） | 先校验依赖插件是否已安装，缺失时拒绝并列出缺少的 key |
| 启停（Switch） | 仅对已安装插件可用；停用后插件功能立即失效，不需要卸载 |
| 卸载（Uninstall） | 二次确认后清除安装状态与启用状态；内置插件不显示卸载按钮 |
| 详情（Details） | 展示版本/作者/路由前缀/任务类型/权限/依赖，并可编辑插件配置（由 manifest 的 `configSchema` 生成表单） |
| 插件功能 | `Order CSV export` 启用后卡片出现「Generate orders export」，任务进入持久化队列，完成后在导出历史中下载 |

插件元数据（名称、版本、权限、依赖、路由、导航、任务类型、配置 schema）来自 `apps/api/src/plugins/manifests.ts`，每次启动同步到 `plugin` 表但不会覆盖安装/启用状态；管理端导航由 `GET /api/plugins/navigation` 下发，新增插件无需改 `shell.tsx`。内置插件 `Alipay / WeChat Pay`（`cn-payments`）不可卸载：停用后创建支付宝/微信支付意图会直接返回 400。内置插件 `Transactional email`（`email-notifications`）停用后不再生成订单通知邮件，其「Notifications」导航项也会随插件停用消失。

接口：

| 方法与路径 | 权限 | 说明 |
| --- | --- | --- |
| `GET /api/plugins` | 登录用户 | 插件列表与统计 |
| `GET /api/plugins/navigation` | 登录用户 | 已启用插件贡献的导航分组 |
| `GET /api/plugins/:key/config` | 登录用户 | 配置 schema 与当前值 |
| `PUT /api/plugins/:key/config` | admin | 保存插件配置（按 schema 校验并写入审计） |
| `POST /api/plugins/:key/install` | admin | 安装插件（依赖缺失或已安装返回 400） |
| `POST /api/plugins/:key/uninstall` | admin | 卸载插件（内置或未安装返回 400） |
| `PATCH /api/plugins/:key` | admin | `{"enabled": true/false}` 启停（未安装返回 400） |
| `POST /api/plugins/csv-export/jobs` | admin | 入队一次订单导出，返回任务记录 |
| `GET /api/plugins/csv-export/jobs` | 登录用户 | 最近导出文件与任务状态 |
| `GET /api/plugins/csv-export/jobs/:id/download` | 登录用户 | 下载导出文件 |
| `GET /api/plugins/csv-export/orders.csv` | admin | 同步导出（兼容旧入口，插件未启用返回 400） |

如何新增一个插件，见 [插件开发指引](./plugin-development-guide.md) 的「注册插件清单」小节。

### 3.14 通知邮件（Notifications）

位于侧边栏「销售 → Notifications」，展示由订单流转生成的交易邮件（对应内置插件 `email-notifications`，导航项由插件清单下发）。

| 能力 | 说明 |
| --- | --- |
| 自动生成 | 订单进入「等待付款 / 授权 / 结算 / 发货 / 送达 / 取消」时，按事件选择模板并写入出站箱 |
| 模板 | `order-confirmation`、`payment-authorized`、`payment-settled`、`order-shipped`、`order-delivered`、`order-cancelled` |
| 管理模板 | `admin-invite`（新建管理员时自动入队）、`admin-password-reset` |
| 状态 | `queued`（排队）、`sent`（已发送）、`failed`（失败），可按状态与收件人/主题/订单号筛选 |
| 预览 | 抽屉中展示主题、模板、尝试次数、发送时间与邮件正文（沙箱 iframe） |
| 重发 | 重新入队并投递，尝试次数累加；失败按队列退避重试 |
| 插件门控 | 插件停用后不再生成新邮件，重发返回 400；历史记录仍可查看 |

> 配置 `SMTP_HOST`（及 `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM`）后通过 `nodemailer` 真实投递；未配置时记录会标记为 `sent` 但不访问外部服务。插件详情中的「Reply-to address」会写入配置并作用于后续投递。

接口：

| 方法与路径 | 权限 | 说明 |
| --- | --- | --- |
| `GET /api/notifications` | 登录用户 | 列表（`status`、`search`、`page`、`pageSize`），返回状态计数与插件是否启用 |
| `GET /api/notifications/:id` | 登录用户 | 详情，含 `bodyHtml` |
| `POST /api/notifications/:id/resend` | admin | 重新入队；插件停用返回 400 |

### 3.15 Webhook

订单事件可外发到自建端点：`order.created`、`order.state-changed`、`order.fulfilled`、`order.delivered`、`order.refund-requested`、`order.refund-updated`。

- 每个端点保存 URL、订阅事件（逗号分隔，`*` 表示全部）与签名密钥；创建时返回一次明文密钥。
- 投递使用 `POST` + JSON，请求头包含 `X-Arclight-Event`、`X-Arclight-Delivery` 与 `X-Arclight-Signature: sha256=<HMAC-SHA256(body, secret)>`；超时 5 秒。
- 投递先落 `webhook_delivery` 再发送，记录响应码、尝试次数与错误；失败按队列退避重试。
- 系统页「Failed jobs」可查看并重试最终失败的投递任务。

接口：

| 方法与路径 | 权限 | 说明 |
| --- | --- | --- |
| `GET /api/webhooks` | 登录用户 | 端点列表与最近 20 条投递记录 |
| `POST /api/webhooks` | admin | 创建端点，返回 `{ item, secret }` |
| `PATCH /api/webhooks/:id` | admin | 更新 URL / 事件 / 描述 / 启停 |
| `DELETE /api/webhooks/:id` | admin | 删除端点（连带投递记录） |

### 3.16 系统诊断

设置页「System」标签展示数据库驱动与连通性、缓存模式、队列计数（待处理/运行中/已处理/失败）、迁移版本、失败任务列表与运行时信息。

- 队列任务落库到 `job_record`，重启后继续执行 `pending` 与中断的 `running` 任务；失败任务可在页面直接「Retry」。
- 每个 `/api` 请求都会记录方法、路径、状态码、耗时与操作者；5xx 会额外记录堆栈，响应体统一为 `{ statusCode, message, error, path, timestamp }`，不返回堆栈。
- 超过 `SLOW_QUERY_MS`（默认 400ms）的 SQL 会写 warn 日志。

| 方法与路径 | 权限 | 说明 |
| --- | --- | --- |
| `GET /api/system/status` | admin | 运行状态、队列计数、失败任务与迁移版本 |
| `POST /api/system/jobs/:id/retry` | admin | 重新入队一个失败任务 |

### 3.17 多渠道（Channels）

- 侧边栏顶部的渠道切换器决定当前工作区；选择保存在浏览器 `localStorage`，切换后页面会重新加载。
- 每个请求通过 `x-channel-code` 请求头或 `?channel=` 查询参数指定渠道；未指定时使用默认渠道（`channel.is_default = true`，迁移会把最早的渠道设为默认）。
- 商品、变体价格、订单、税率与配送方式都带 `channel_id`：切换到第二渠道后看不到第一渠道的商品与订单，商品/集合 slug、SKU、配送方式 code 按渠道唯一。
- 每个渠道有独立的货币与默认语言，仪表盘指标、客户订单统计、通知列表与订单 CSV 导出均按当前渠道过滤。
- 渠道在设置页「Channels」标签维护，可新建、编辑与删除；默认渠道不可删除，且仍有商品、订单、税率或配送方式的渠道会被拒绝删除（400 并给出占用数量）。
- 缓存键与 API 密钥限流键都包含渠道，便于按渠道观察与限流。

| 方法与路径 | 权限 | 说明 |
| --- | --- | --- |
| `GET /api/channels` | 登录用户 | 渠道列表（含商品/订单数量、默认标记） |
| `POST /api/channels` | admin | 新建渠道（`code`、`name`、`currency`、`defaultLanguage` 等） |
| `PATCH /api/channels/:id` | admin | 更新渠道名称、货币、语言、含税定价等 |
| `DELETE /api/channels/:id` | admin | 删除空渠道（默认渠道与仍有数据的渠道会被拒绝） |

### 3.18 多语言内容（Translations）

- 商品、集合与属性支持人工译文，表结构分别为 `product_translation`、`collection_translation`、`facet_translation`，以 `(实体 id, language)` 唯一。
- 商品详情新增「Translations」标签，选择 ZH / EN 后填写名称、slug 与描述并保存；集合与属性的编辑弹窗内也有相同的翻译区域。内容语言固定为 `en` 与 `zh`，其他语言代码会被接口拒绝（400）。
- 读取接口传 `?language=zh` 时返回对应译文；缺失的字段逐项回退到渠道默认语言的基础内容，因此默认语言行为与之前完全一致。
- 商品搜索会同时匹配基础名称与当前语言译文；同一语言下的 slug 唯一，重复会返回 409。
- 订单与客户不做翻译，订单行保存的是下单时的名称快照。

| 方法与路径 | 权限 | 说明 |
| --- | --- | --- |
| `GET /api/products?language=zh` | 登录用户 | 按语言返回商品列表（缺译文回退默认语言） |
| `GET /api/products/:id?language=zh` | 登录用户 | 商品详情，附带 `translations`、`language`、`defaultLanguage` |
| `PUT /api/products/:id/translations/:language` | admin | 新增/覆盖商品译文（`name`、`description`、`slug`） |
| `DELETE /api/products/:id/translations/:language` | admin | 删除商品译文 |
| `PUT /api/collections/:id/translations/:language` | admin | 集合译文 |
| `PUT /api/facets/:id/translations/:language` | admin | 属性译文 |

### 3.19 自定义字段（Custom fields）

- 自定义字段用于存放商品或客户的附加信息（如保修月数、VIP 等级），支持 `text`、`number`、`boolean`、`select` 四种类型，可设必填与「公开」。
- **与 facet 的区别**：facet 是面向目录筛选的结构化属性（有可选值、可被商品勾选、会出现在筛选器）；自定义字段是实体级键值元数据，不参与筛选，适合运营侧的一次性信息。需要筛选请用 facet。
- 定义在设置页「Custom fields」标签维护，可选择 Product fields / Customer fields，新建、编辑、删除；删除定义会同时删除已存储的值。
- 商品详情的「Custom fields」标签与客户抽屉会动态渲染表单；商品字段随「Save changes」一起保存，客户字段单独点击「Save」保存。
- 服务端校验：未定义的 key 返回 400（`Unknown custom field: …`），必填缺失返回 400，`number` 必须是数字，`select` 必须命中配置选项；仅提交部分字段时未提交的必填字段同样会被拒绝。
- 只读接口 `GET /api/custom-fields/values/:entity/:id` 只输出 `is_public = true` 的字段，供集成方读取。

| 方法与路径 | 权限 | 说明 |
| --- | --- | --- |
| `GET /api/custom-fields?entity=product` | 登录用户 | 字段定义列表（含 `entities` 与 `types` 元数据） |
| `POST /api/custom-fields` | admin | 新建定义（`entity`、`key`、`label`、`type`、`required`、`options`、`isPublic`） |
| `PATCH /api/custom-fields/:id` | admin | 更新标签、类型、必填、选项、公开与排序 |
| `DELETE /api/custom-fields/:id` | admin | 删除定义及其存储值 |
| `GET /api/custom-fields/values/:entity/:id` | 登录用户 | 只读公开字段值 |

### 3.20 公开店铺 API（Storefront）

`/api/storefront/*` 是给前端店铺使用的公开接口，**不需要登录**，也不复用后台守卫；访问范围仍由 `x-channel-code` / `?channel=` 决定，未指定时为默认渠道。

- 只读目录：商品列表/详情、集合树、属性与库存状态。响应只包含公开字段（名称、slug、描述、图片、价格区间、集合、属性、公开自定义字段），不返回成本、内部备注、精确库存或 `enabled` 等后台字段。
- 缓存：只读接口按「渠道 + 语言 + 参数 + 目录版本」缓存 `STOREFRONT_CACHE_TTL` 秒，命中时响应头 `X-Arclight-Cache: HIT`，回源为 `MISS`；商品/订单变更会 bump 目录版本，无需手工清理。
- 限流：独立的 IP+渠道桶（`STOREFRONT_RATE_LIMIT_PER_MINUTE`，默认 120/分钟），与后台登录/API 密钥限流互不影响；超限返回 429 与 `Retry-After: 60`，响应头 `X-RateLimit-Limit` 给出当前上限。
- 语言：只接受 `en` / `zh`，其他值回退渠道默认语言；缺译文时逐字段回退基础内容。
- 购物车：`POST /carts` 返回不可猜测的 `token`，后续通过路径中的 token 读写；购物车按渠道隔离，30 天未活动的购物车会在新建购物车时顺带清理。
- 结算：`POST /checkout` 复用订单域服务（`OrdersService.createOrder` + `placeOrder`），促销、税费与库存计算与后台完全一致；成功后订单以 `ArrangingPayment` 出现在后台订单列表，购物车被删除。`checkout` 可直接传 `lines`，也可传 `cartToken` 复用购物车内容。
- 支付回调：`POST /payments/callback` 使用 `x-arclight-signature: <hex>`，对**原始请求体**做 HMAC-SHA256（密钥 `STOREFRONT_PAYMENT_SECRET`）。事件写入 `payment_event`，相同 `eventId` 重放返回 `alreadyProcessed: true` 且不会重复流转或扣减库存；`authorized` 推进到 `PaymentAuthorized`，`settled` 继续推进到 `PaymentSettled`，`failed` 取消订单并回补库存。

| 方法与路径 | 权限 | 说明 |
| --- | --- | --- |
| `GET /api/storefront/products` | 公开 | 商品列表；`search`、`collection`（slug）、`facetValueIds`、`sort`、`page`、`pageSize`、`language` |
| `GET /api/storefront/products/:slug` | 公开 | 商品详情（支持译文 slug），含变体、集合、属性与公开自定义字段 |
| `GET /api/storefront/collections` | 公开 | 集合树与已上架商品数 |
| `GET /api/storefront/facets` | 公开 | 属性、属性值与已上架商品数 |
| `GET /api/storefront/stock?skus=A,B` | 公开 | 库存状态（`in-stock` / `out-of-stock` / `unknown`），不含数量 |
| `POST /api/storefront/carts` | 公开 | 新建购物车，返回 `token` |
| `GET /api/storefront/carts/:token` | 公开 | 购物车与实时报价（与后台同一计价引擎） |
| `PATCH /api/storefront/carts/:token` | 公开 | 设置邮箱或优惠码 |
| `POST /api/storefront/carts/:token/lines` | 公开 | 添加行（同 SKU 累加，单行上限 99） |
| `PATCH /api/storefront/carts/:token/lines/:sku` | 公开 | 修改数量（`0` 删除该行） |
| `DELETE /api/storefront/carts/:token/lines/:sku` | 公开 | 删除行 |
| `POST /api/storefront/checkout` | 公开 | 下单并占库；`cartToken` 或 `lines` 二选一，必填邮箱 |
| `POST /api/storefront/payments/callback` | HMAC 签名 | 支付事件回调（`eventId`、`type`、`orderId`/`orderCode`） |

示例（本地开发）：

```bash
TOKEN=$(curl -s -X POST http://localhost:3001/api/storefront/carts \
  -H 'content-type: application/json' -d '{"customerEmail":"shopper@example.com"}' | jq -r .token)

curl -s -X POST "http://localhost:3001/api/storefront/carts/$TOKEN/lines" \
  -H 'content-type: application/json' -d '{"sku":"NIMWIRHEA-01","quantity":2}'

curl -s -X POST http://localhost:3001/api/storefront/checkout \
  -H 'content-type: application/json' \
  -d "{\"cartToken\":\"$TOKEN\",\"shippingMethodCode\":\"standard-shipping\"}"
```

签名回调：

```bash
BODY='{"eventId":"evt-1","orderCode":"ARC-100129","type":"settled"}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$STOREFRONT_PAYMENT_SECRET" -r | cut -d' ' -f1)
curl -s -X POST http://localhost:3001/api/storefront/payments/callback \
  -H 'content-type: application/json' -H "x-arclight-signature: $SIG" -d "$BODY"
```

---

## 4. 部署

### 4.1 构建产物

```bash
npm ci
npm run build
```

- `apps/api/dist/`：编译后的 Nest 应用，入口 `main.js`
- `apps/api/dist/public/`：管理端静态导出（由 `scripts/copy-admin.mjs` 从 `apps/admin/out` 复制，复制前会清空目标目录）

### 4.2 生产运行

```bash
NODE_ENV=production \
JWT_SECRET=<64 位十六进制> \
SEED_DEMO_DATA=true \
PORT=8000 \
node apps/api/dist/main.js
```

要点：

- 平台健康检查通常请求 `/api/health`，必须让其返回 200；数据库不可用时该接口返回 503。
- `index.html` 与静态资源分别使用 `no-cache` 与 `immutable` 缓存策略，缺失的 `/_next/*` 资源返回 404 而不是回退成 HTML。
- 生产环境未设置 `JWT_SECRET` 时进程会拒绝启动，日志前缀为 `[Bootstrap]`。

### 4.3 持久化

- 使用 PGlite 时，`PGLITE_DIR` 必须指向持久卷，否则实例重启后数据丢失。
- 使用 PostgreSQL 时无需挂载数据目录；`sslmode=verify-ca/verify-full` 会校验证书，`require` 只加密不校验。
- 未配置 Redis 时，缓存与队列都在进程内存中（上限 5000 键）。多实例部署请配置 Redis，否则各实例缓存与限流互不可见。

---

## 5. 故障排查

| 现象 | 排查方向 |
| --- | --- |
| 启动即退出，日志提示 `JWT_SECRET must be set` | 设置 ≥ 32 字符的 `JWT_SECRET` |
| 页面白屏且控制台报 `Unexpected token '<'` | 静态资源被回退成 HTML。确认运行的是修复后的 `main.ts`，并清理浏览器缓存/强制刷新 |
| 登录后立刻回到登录页 | 检查 `COOKIE_SECURE` 与访问协议是否一致；HTTP 环境需 `COOKIE_SECURE=false` |
| 登录提示「尝试过多」 | 同一 IP 5 分钟内超过 12 次或同一账号超过 8 次，等待窗口过期 |
| viewer 账号操作报 403 | 属预期行为，改用 admin 或 superadmin 账号 |
| 仪表盘指标为空 | `SEED_DEMO_DATA` 是否为 false；或数据库中没有已支付订单 |
| 订单流转报「订单已变更，请刷新重试」 | 另一会话已推进该订单，刷新后重试 |
| 系统页显示缓存 `memory` | 未配置 `REDIS_URL` 或 Redis 不可达，属降级模式 |
| 中文界面仍出现英文 | 该文案为接口数据（商品名、状态枚举以外的字段），或字典缺失；英文为兜底 |
| 数据库慢查询 | 检查 `order_event`、`customer`、`asset`、`product(featured_asset)` 等索引是否存在（启动时自动创建） |
| 店铺接口返回 429 | 达到 `STOREFRONT_RATE_LIMIT_PER_MINUTE`（按 IP+渠道计），等待 `Retry-After` 秒或调高上限 |
| 支付回调 401 / 503 | 401 为签名不匹配（对原始 body 计算 HMAC，需带 `x-arclight-signature`）；503 为生产未设置 `STOREFRONT_PAYMENT_SECRET` |
| 支付回调返回 `alreadyProcessed` | 相同 `eventId` 已处理过，属幂等保护，不会重复结算 |

日志定位：

```bash
# 本地
node apps/api/dist/main.js 2>&1 | tee api.log

# 只看错误与启动信息
grep -E "\[Bootstrap\]|\[DbService\]|ERROR" api.log
```

---

## 6. 常用接口速查

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/auth/login` | 登录，写入会话 Cookie |
| POST | `/api/auth/logout` | 登出 |
| GET | `/api/auth/me` | 当前用户 |
| GET | `/api/health` | 公开健康检查（DB 不可用时 503） |
| GET | `/api/dashboard?days=30` | 仪表盘数据 |
| GET/POST | `/api/products` | 商品列表 / 新建 |
| GET/PATCH/DELETE | `/api/products/:id` | 商品详情（`?language=de` 返回译文）/ 更新 / 删除 |
| PUT/DELETE | `/api/products/:id/translations/:language` | 维护商品译文（需 admin） |
| POST | `/api/products/bulk` | 批量启用/停用/删除 |
| PUT/DELETE | `/api/collections/:id/translations/:language` | 维护集合译文（需 admin） |
| PUT/DELETE | `/api/facets/:id/translations/:language` | 维护属性译文（需 admin） |
| GET/POST | `/api/custom-fields` | 自定义字段定义列表 / 新建（需 admin） |
| PATCH/DELETE | `/api/custom-fields/:id` | 更新 / 删除字段定义（需 admin） |
| GET | `/api/custom-fields/values/:entity/:id` | 只读公开字段值 |
| GET/POST | `/api/channels` | 渠道列表 / 新建（需 admin） |
| PATCH/DELETE | `/api/channels/:id` | 更新 / 删除渠道（需 admin，默认渠道与有数据渠道受保护） |
| GET/POST | `/api/collections` | 集合树形列表 / 新建（可带 `parentId`） |
| PATCH/DELETE | `/api/collections/:id` | 更新（可改 `parentId`）/ 删除 |
| GET | `/api/orders` | 订单列表（`state`、`search`、`page`、`pageSize`） |
| POST | `/api/orders/:id/transitions` | 订单状态流转 |
| GET | `/api/customers` | 客户列表（`search`、`groupId`） |
| GET | `/api/system/status` | 系统诊断（需 admin 及以上） |
| PATCH | `/api/global-settings` | 更新全局设置 |
| GET | `/api/plugins` | 插件列表与统计 |
| POST | `/api/plugins/:key/install` / `uninstall` | 安装 / 卸载插件 |
| PATCH | `/api/plugins/:key` | 启用 / 停用插件 |
| GET | `/api/plugins/csv-export/orders.csv` | 导出订单 CSV（需该插件启用） |
| GET | `/api/notifications` | 交易邮件列表（`status`、`search`） |
| GET | `/api/notifications/:id` | 邮件详情（含正文 HTML） |
| POST | `/api/notifications/:id/resend` | 重发邮件（需 admin） |
| GET/POST | `/api/api-keys` | API 密钥列表 / 创建（需 admin，明文仅返回一次） |
| DELETE | `/api/api-keys/:id` | 撤销 API 密钥（需 admin） |
| GET | `/api/storefront/products` 等 | 公开店铺只读接口（商品/集合/属性/库存，详见 3.20） |
| POST | `/api/storefront/carts`、`/api/storefront/checkout` | 公开购物车与结算下单 |
| POST | `/api/storefront/payments/callback` | 支付回调（HMAC 签名 + `payment_event` 幂等） |

除 `/api/storefront/*` 与健康检查外，所有接口默认需要登录；写操作需要 `admin` 或更高角色。分页参数 `pageSize` 上限 100，`page` 上限 1000（店铺接口 `pageSize` 可为 1–100）。除登录与健康检查外，`x-api-key` 或 `Authorization: Bearer ak_…` 也可作为凭证，权限由密钥角色决定。

渠道相关接口通过 `x-channel-code: <code>` 请求头或 `?channel=<code>` 指定渠道，缺省使用默认渠道；未知渠道返回 400。内容接口通过 `?language=<code>` 指定返回语言（仅 `en` / `zh`），缺译文时回退渠道默认语言。公开店铺接口独立限流，超限返回 429。
