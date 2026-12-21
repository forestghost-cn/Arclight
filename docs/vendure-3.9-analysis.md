# Vendure 3.9 分析与洁净室还原方案

## 1. 许可与法律边界（先看这个）

- 仓库：`vendure-ecommerce/vendure`，tag `v3.9.0`。
- `packages/admin-ui/package.json` 标注 `GPL-3.0-or-later`，根 LICENSE 为 GPLv3 / 商业双许可。
- **复制源码再改皮仍然构成衍生作品**，必须继续以 GPLv3 分发，商业闭源不可行。
- 因此本项目采用洁净室式还原：
  - 只提取**功能事实**：信息架构、领域字段、状态机、交互流程（事实与方法不受版权保护）。
  - 不复制任何源码、注释、文案、样式文件、图标、Logo、品牌名。
  - 全部用 NestJS + Next.js 重新实现，自有数据模型与 API 设计。
  - 产品命名为 **Arclight**，与 Vendure GmbH 无关联。

## 2. 源码结构（用于功能盘点）

| 包 | 作用 | 对本项目的意义 |
| --- | --- | --- |
| `packages/core` | 领域实体、服务、订单状态机、GraphQL Admin/Shop API | 领域模型与业务规则参考 |
| `packages/admin-ui` | Angular 19 管理端（按业务拆分为 lib/catalog、order、customer、settings 等） | 信息架构与页面清单参考 |
| `packages/dashboard` | 仪表盘 widget 扩展 | 仪表盘指标定义参考 |
| `packages/email-plugin` / `job-queue-plugin` | 邮件与任务队列 | 对应我们的 Redis 队列 |
| `packages/asset-server-plugin` | 资源存储 | 外部对象存储，本项目用图片 URL |

## 3. 管理端信息架构（3.9 实际导航）

- Catalog：Products、Facets、Collections、Assets
- Sales：Orders
- Customers：Customers、Customer Groups
- Marketing：Promotions
- Settings（可折叠）：Sellers、Channels、Stock Locations、Administrators、Roles、Shipping Methods、Payment Methods、Tax Categories、Tax Rates、Countries、Zones、Global Settings
- System（settings 模式）：健康检查、运行信息等

仪表盘默认 widget 布局：`metrics`（订单/销售额图表，宽 12）、`orderSummary`（订单数与订单总额，宽 6）、`latestOrders`（最新订单，宽 6）。

## 4. 核心领域模型（字段级）

- Product：`name/slug/description`（多语言）、`enabled`、`featuredAsset`、`variants`、`optionGroups`、`facetValues`、`channels`
- ProductVariant：`sku`、`listPrice`（含税标记）、`taxCategory`、`trackInventory`、`stockLevels`、`options`
- Order：`code`、`type`、`active`、`orderPlacedAt`、`customer`、`lines`、`surcharges`、`couponCodes`、`payments`、`fulfillments`、`subTotal(WithTax)`、`shipping(WithTax)`、`total(WithTax)`
- Customer：`emailAddress`、`phoneNumber`、`addresses`、`groups`、`orders`
- Collection：`isRoot`、`position`、`isPrivate`、`name/slug/description`、`parent/children`、`productVariants`

本项目的简化映射（保持行为等价、模型不同）：

| Vendure | Arclight |
| --- | --- |
| Product + ProductVariant + ProductOption | `product` + `product_variant`（扁平化） |
| Money（min/max 子类型） | 整数分 `price_cents` |
| Order + OrderLine + Payment + Fulfillment | `shop_order` + `order_line` + 两个状态字段 |
| HistoryEntry | `order_event` |
| Channel / Administrator / Role | `channel` / `admin_user.role` |
| Facet / Collection | `collection` + `collection_id`（首版） |
| Session（DB） | 无状态 JWT + httpOnly Cookie |

## 5. 订单状态机（3.9 事实）

状态集合：`AddingItems`、`ArrangingPayment`、`PaymentAuthorized`、`PaymentSettled`、`PartiallyShipped`、`Shipped`、`PartiallyDelivered`、`Delivered`、`Modifying`、`ArrangingAdditionalPayment`、`Cancelled`（另有草稿态 `Draft`）。

主链路迁移（原文事实）：

```
AddingItems → ArrangingPayment → PaymentAuthorized → PaymentSettled
  → PartiallyShipped → Shipped → PartiallyDelivered → Delivered
任意可履约态 → Cancelled
PaymentSettled/Shipped/... → Modifying → (ArrangingAdditionalPayment) → 回到支付/发货态
```

守卫规则：下单前必须有商品行、客户、配送方式、可售库存；支付态迁移要求金额被 Payment 覆盖；发货/送达要求对应 Fulfillment 状态；取消要求行项目已取消。

本项目的还原：保留主链路的 7 个状态 + 取消分支，把 Payment/Fulfillment 降级为两个枚举字段，守卫只保留"状态合法性 + 必填参数"两层，保证演示完整但实现规模可控。

## 6. 还原策略（逐层）

1. **数据层**：自建 SQL schema（Postgres 方言），`pg` 驱动；无外部数据库时自动切到 PGlite（同一套 SQL），演示数据内置。
2. **内核**：NestJS 模块化服务（auth/catalog/orders/customers/dashboard/settings），REST + DTO 校验；不使用 Vendure 的 GraphQL schema、TypeORM 实体或插件系统。
3. **基础设施**：Redis 做多级缓存（version key 失效）、登录限流、作业队列；缺少 `REDIS_URL` 时降级为进程内实现。
4. **管理端**：Next.js 15 App Router 静态导出，Tailwind 4 设计令牌自建；信息架构对齐 3.9，但页面布局、组件、文案全部重写。
5. **交付**：单 NestJS 进程同时托管 API 与管理端静态资源 → 满足 Trae 云"单 Node 20 进程"约束；外部 Postgres/Redis 通过环境变量接入。

## 7. 与 3.9 的差距（首版有意不做）

- Facets / Assets / Promotions / Customer Groups / Sellers / Stock Locations 等模块未做页面。
- 多语言、多 Channel 定价、TaxZone、Promotion 引擎、支付/物流插件、订单改单（Modifying）不做。
- 文件上传不走本地磁盘（云端无持久盘），资源以 URL 形式管理。
- 这些都在数据模型或路由层预留了扩展位，可按同一模式增量补齐。
