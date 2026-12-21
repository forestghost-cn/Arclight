# Arclight 与 Vendure 偏离检查报告

- 对比对象：Vendure monorepo（`github.com/vendure-ecommerce/vendure`，本地检出于 `/tmp/vendure`，HEAD `d7d7561`，2026-12-21）
- 对比范围：`packages/core/src`（entity / service / config / plugin / api）、`packages/{email-plugin, asset-server-plugin, harden-plugin, job-queue-plugin, graphiql-plugin, telemetry-plugin, mcp-plugin, dashboard, admin-ui-plugin}`
- 基线文档：`README.md`、`docs/operations-guide.md`、`docs/plugin-development-guide.md`、`docs/code-audit-report.md`
- 检查方式：先按域列出 Vendure 能力，再逐项对照本仓库的数据表、接口、页面；随后把文档声明与代码实现逐条核对

判断口径：

| 标记 | 含义 |
| --- | --- |
| 已对齐 | 业务能力等价，仅技术形态不同（REST vs GraphQL） |
| 部分 | 有数据结构或配置，但缺少闭环（不参与计算、缺页面、缺校验） |
| 缺失 | 没有对应实现 |
| 不适用 | 与「单进程运营后台」定位无关，或已明确不做 |

---

## 1. 结论摘要

### 1.1 定位差异（不是缺陷）

Vendure 是 headless commerce 框架：GraphQL Admin/Shop 双 API、TypeORM 实体、插件元数据与动态扩展（GraphQL schema/Admin UI/worker）、多渠道、多语言实体翻译、自定义字段。Arclight 是单进程运营后台：Nest REST + 静态导出的 Next.js 管理端、单渠道、单界面语言（仅 UI 多语言）。因此以下 Vendure 能力属于「形态差异」而非遗漏：Shop API 与店面、GraphQL 复杂度防护、Admin UI 扩展机制、实体级翻译与自定义字段、v4 升级插件、MCP/GraphiQL 插件。

### 1.2 运营后台场景下的真实缺口

| 优先级 | 缺口 | 影响 |
| --- | --- | --- |
| P0 | 促销（promotion）只有配置，不参与订单计价，券码无兑换记录，`usage_count` 不递增 | 「促销」模块对业务无实际作用 |
| P0 | 订单只有状态机，没有履约单（Fulfillment）、退款（Refund）、订单编辑（加减行 / surcharge） | 发货与售后无法追溯 |
| P0 | 通知任务只写日志，没有出站邮件、模板、失败重试与可查看记录 | 客户收不到任何通知，运营无法核对 |
| P1 | 库存只有一个 `stock_on_hand` 字段，没有库存地点、库存流水、预留/分配 | 多仓、盘点、库存审计缺失 |
| P1 | 商品没有选项（Option / OptionGroup），变体只能逐条手工建 | 与 Vendure 的变体生成模型偏离 |
| P1 | 没有 API Key，程序化访问只能复用人工会话 | 对接外部系统困难，违反最小权限 |
| P1 | 配送方式「按重量」没有重量字段，运费/税费不参与订单计算 | 运费与税费只是展示配置 |
| P1 | 没有国家/省份/区域（Zone）实体，税费 `zone` 是固定下拉文本 | 税率无法按收货地解析 |
| P2 | 资源只有 URL 登记，没有上传、图像处理与多尺寸 preset | 运营需自行托管图片 |
| P2 | 搜索为 `ILIKE`，没有索引与全文检索插件 | 数据量变大后性能下降 |
| P2 | 客户没有账号、邮箱验证、密码重置；没有客户侧 API | 仅能后台代客下单 |
| P2 | 插件无动态加载、无插件自带迁移/页面/权限声明；队列重启丢任务 | 插件生态能力弱于 Vendure |

### 1.3 本轮已补全

| 补全项 | 对应 Vendure 能力 | 落点 |
| --- | --- | --- |
| 邮件出站箱（模板、记录、重发、按插件启停） | `@vendure/email-plugin`（order-confirmation 等默认 handler、dev mailbox） | `apps/api/src/notifications`、`/notifications` 页面、`email-notifications` 插件 |
| API Key 管理与会话外鉴权 | core `ApiKeyService` + `api-key` 实体 | `apps/api/src/api-keys`、设置页「API keys」标签 |
| 队列任务处理器注册表 | Vendure `JobQueueStrategy` + 事件订阅 | `apps/api/src/infra/queue.service.ts` 的 `registerHandler()` |

其余缺口的补全顺序见 `docs/vendure-plugin-plan.md`（该文件不入库）。

---

## 2. 能力矩阵

### 2.1 目录（Catalog）

| Vendure 能力 | Arclight 现状 | 判定 | 证据 |
| --- | --- | --- | --- |
| Product / ProductVariant | `product`、`product_variant` | 已对齐 | `apps/api/src/db/schema.ts`、`catalog/catalog.service.ts` |
| 商品选项 OptionGroup / ProductOption 生成变体 | 无 | 缺失 | — |
| Facet / FacetValue 与商品绑定 | `facet`、`facet_value`、`product_facet_value` | 已对齐 | `facets/facets.service.ts` |
| Collection 多级嵌套 | `collection.parent_id` + 递归 CTE | 已对齐 | `catalog.service.ts` 的 `listCollections()` |
| Collection 动态筛选（collection filters） | 只有静态归属 | 缺失 | `package/core/src/config/catalog/default-collection-filters.ts` 对照 |
| 商品多渠道 / 多币种价格 | 单渠道单一 `price_cents` | 不适用（单渠道） | `channel` 表仅一条 |
| 变体重量、税率分类 | 无 `weight`、无 `tax_category_id` | 缺失 | `product_variant` 表 |
| Asset 上传、sharp 预览、S3 存储 | 仅登记 URL | 部分 | `assets/assets.service.ts` |
| 实体翻译 / 自定义字段 | 无 | 不适用（英文为 key 的界面翻译） | — |

### 2.2 促销与定价

| Vendure 能力 | Arclight 现状 | 判定 | 证据 |
| --- | --- | --- | --- |
| Promotion 条件（最小金额、包含商品、客户分组、facet） | 无 | 缺失 | Vendure `config/promotion/conditions/*` |
| Promotion 动作（整单/行折扣、免运费、买赠） | 只有 `discount_type` + `discount_value` | 部分 | `promotions/promotions.service.ts` |
| 券码兑换与使用次数 | `code` 唯一、`usage_count` 字段存在但从不递增 | 部分 | `promotion` 表、`usage_count` 无写入 |
| 订单计价接入 | 订单无折扣字段，金额为种子静态值 | 缺失 | `shop_order` 表 |

### 2.3 订单、履约与售后

| Vendure 能力 | Arclight 现状 | 判定 | 证据 |
| --- | --- | --- | --- |
| 订单状态机（含 Draft/AddingItems/PartiallyShipped） | 简化流程 `ArrangingPayment → … → Delivered`，任意未完单可取消 | 部分 | `orders/orders.service.ts` 的 `FLOW` |
| 订单编辑（Modifying / ArrangingAdditionalPayment）、surcharge | 无 | 缺失 | Vendure `default-order-process.ts` |
| Fulfillment 履约单（部分发货、物流单号、handler） | 只有 `fulfillment_state` 文本 | 缺失 | Vendure `entity/fulfillment` |
| Refund 退款单与退款流程 | 取消订单只改状态 | 缺失 | Vendure `entity/refund`、`config/refund` |
| HistoryEntry 审计 | `order_event` + 时间线 | 已对齐 | `order_event` 表、订单抽屉 |
| 库存扣减 / 回补 | 下单与取消同事务处理 | 已对齐 | `orders.service.ts` 事务块 |
| 订单创建 / 草稿订单 | 只有种子数据，无创建接口 | 缺失 | `orders.controller.ts` 仅 list/detail/transition |

### 2.4 库存

| Vendure 能力 | Arclight 现状 | 判定 |
| --- | --- | --- |
| StockLocation 多地点 | 无 | 缺失 |
| StockMovement 流水（入库/出库/调整/分配） | 无 | 缺失 |
| StockLevel 按地点统计、可售库存计算 | 单一 `stock_on_hand` | 部分 |
| 缺货阈值、允许缺货下单 | 全局设置中有开关 | 已对齐（仅设置项） |

### 2.5 客户

| Vendure 能力 | Arclight 现状 | 判定 |
| --- | --- | --- |
| Customer / Address / Group | `customer`、`customer_address`、`customer_group` | 已对齐 |
| 客户账号、邮箱验证、密码重置、会话 | 无 | 缺失 |
| 客户分组用于促销条件 | 分组仅用于筛选 | 部分 |

### 2.6 支付与退款

| Vendure 能力 | Arclight 现状 | 判定 |
| --- | --- | --- |
| PaymentMethod 配置 + handler | `payment_method` + 处理器白名单 | 部分（不发起真实支付） |
| Payment 记录、状态流转、退款 | 只有 `payment_state` 文本 | 缺失 |
| 支付宝 / 微信支付沙箱 | `cn-payments` 插件（意图、签名、模拟结算） | 部分（沙箱） |

### 2.7 配送、税费与区域

| Vendure 能力 | Arclight 现状 | 判定 |
| --- | --- | --- |
| ShippingMethod + 资格检查 + 计算器 | 配置化运费（固定/免运费/按重量） | 部分（不参与订单计算） |
| 重量计算所需的变体重量 | 无 `weight` 字段 | 缺失 |
| Zone / Country / Province 实体 | 无；税费 `zone` 为固定文本 | 缺失 |
| TaxCategory / TaxRate | 有，含 zone 文本与税率 | 部分（不按收货地解析） |

### 2.8 系统、安全与通知

| Vendure 能力 | Arclight 现状 | 判定 |
| --- | --- | --- |
| Administrator / Role / 权限 | `admin_user` + 三角色 + 守卫 | 已对齐 |
| Channel | `channel` 单条，可编辑 | 部分（单渠道） |
| API Key | 本轮新增 | 已对齐 |
| 会话缓存与撤销 | JWT + 每次回查账号状态 | 已对齐 |
| 登录限流 | IP 12 次 / 账号 8 次 / 5 分钟 | 已对齐 |
| 邮件通知（模板、事件、dev mailbox） | 本轮新增出站箱 | 部分（不接 SMTP） |
| Webhook / 事件外发 | 无 | 缺失 |
| 全文搜索索引 | `ILIKE` 查询 | 部分 |
| Health check / 系统诊断 / 缓存 / 队列 | 有 | 已对齐 |
| 任务持久化、多实例锁 | 进程内队列，重启丢在途任务 | 部分 |
| 遥测 / OpenTelemetry / MCP | 无 | 不适用 |

### 2.9 插件体系

| Vendure 能力 | Arclight 现状 | 判定 |
| --- | --- | --- |
| 插件元数据（配置、实体、服务、GraphQL 扩展、Admin UI 扩展、worker） | `plugin` 表 9 个字段 + 安装/启停 | 部分 |
| 安装 / 卸载 / 启停与门控 | 有（`cn-payments`、`csv-export`） | 已对齐 |
| 构建期显式注册 | 有（`docs/plugin-development-guide.md`） | 已对齐 |
| 动态加载 / 插件自带迁移与权限声明 | 无 | 缺失（定位取舍） |

---

## 3. 文档与代码偏离核对

| # | 文档位置 | 文档声明 | 代码事实 | 处理 |
| --- | --- | --- | --- | --- |
| D1 | `docs/operations-guide.md` §3.12 | 管理员「邀请（邮箱 + 角色 + 临时密码 ≥ 8 位）」 | `POST /api/users` 直接建号，不发邀请 | 改为「新建」，并在插件计划中登记「管理员邀请邮件」 |
| D2 | `docs/operations-guide.md` §3.6 | 「下单时按订单行扣减库存」 | 实际在流转到 `ArrangingPayment`（placeOrder）时扣减 | 文案明确为「下单（置为待付款）时」 |
| D3 | `docs/operations-guide.md` §3.9 | 配送计算方式含「按重量」 | 无重量字段，运费不参与订单计算 | 补充「当前为配置项」说明 |
| D4 | `docs/operations-guide.md` §3.11 | 税率「可限定国家/地区」 | `zone` 为固定下拉文本，不按收货地址解析 | 补充「仅作记录」说明 |
| D5 | `README.md` 功能表 | 促销「百分比/固定金额折扣、时间窗口」 | 配置存在，但不参与订单计价 | 功能表补注「尚未接入计价」 |
| D6 | `README.md` 功能表 | 未提及通知与 API Key | 本轮新增 | 补两行 |
| D7 | `docs/plugin-development-guide.md` §2.5 | 后台任务需在 `queue.service.ts` 的 `handle()` 增加 case | 新增注册表后，插件可在自己的 `onModuleInit` 注册 | 更新为推荐 `registerHandler()` |
| D8 | `docs/code-audit-report.md` H7 / M9 | 会话不可撤销、订单列表无缓存 | 仍未处理 | 保留为已知待办 |
| D9 | `docs/operations-guide.md` §6 | 接口速查表 | 本轮新增 `/api/notifications*`、`/api/api-keys*` | 补表 |

核对结论：除上述 9 条外，操作手册中的接口路径、权限、环境变量、演示账号、插件行为与代码一致；`docs/plugin-development-guide.md` 的目录约定、DTO/权限/缓存示例与现有模块一致。

---

## 4. 与 Vendure 的模型差异提示（避免误移植）

1. **计价模型**：Vendure 以 `OrderLine` 为最小计价单位（含折扣、税、促销调整），并用 `OrderModification` 记录改单；Arclight 的金额直接落在 `shop_order`，若引入促销需先补 `order_line` 折扣与税费字段，否则只能做「展示型折扣」。
2. **库存模型**：Vendure 的 `StockLevel` 按 `(stockLocation, productVariant)` 存储，`StockMovement` 追加式记账；Arclight 的 `stock_on_hand` 是可变字段，直接改造会丢失历史，建议先加流水表再迁移。
3. **履约模型**：Vendure 的 Fulfillment 与 OrderLine 是多对多（支持部分发货）；Arclight 只有订单级 `fulfillment_state`，做部分发货必须新增 `fulfillment` + `fulfillment_line`。
4. **插件模型**：Vendure 插件是编译期装饰器 + 元数据扫描；Arclight 是显式模块 + 安装状态表，移植插件时应改写为「Nest 模块 + `PluginsService.isEnabled()` 门控」，而不是照搬 `@VendurePlugin`。
5. **多语言**：Vendure 的翻译作用于实体字段；Arclight 的 i18n 只作用于界面文案，商品名等数据不翻译。

---

## 5. 验证记录

- `npm run typecheck`（API + 管理端）通过
- `npm run build` 通过，管理端静态导出包含 `/notifications` 页面
- 全新 PGlite 数据目录启动，`email_outbox`、`api_key` 建表无报错，`/api/health` 返回 200
- 本地接口验证：
  - 订单 `authorizePayment` 流转后生成 `payment-authorized` 邮件记录，状态由 `queued` 变为 `sent`
  - `POST /api/notifications/:id/resend` 重新入队并把尝试次数累加到 2
  - 停用 `email-notifications` 后重发返回 400，列表 `enabled=false`
  - 创建 viewer 密钥后可读取 `/api/orders`、`/api/notifications`；写订单流转返回 403；撤销后返回 401
- 浏览器验证：登录后 `/notifications/` 与 `/settings/?tab=api-keys` 正常渲染

（结果见提交说明；本报告随代码入库，插件补全计划不入库。）
