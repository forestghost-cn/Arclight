# Arclight 插件开发指引

本指引说明如何在 Arclight 中新增一个业务插件（以「供应商 Suppliers」为例），覆盖数据层、NestJS 接口、权限、缓存、管理端页面、导航、类型、多语言、验证与部署。阅读前建议先看 [操作手册](./operations-guide.md)。

Arclight 是单仓单进程结构，一个「插件」= 一个后端模块 + 一个管理端页面 + 一份多语言词条。没有动态加载机制，插件在构建期通过显式注册接入。

---

## 0. 目录约定

```
apps/api/src/
  <plugin>/
    <plugin>.module.ts      # Nest 模块声明
    <plugin>.controller.ts  # 路由 + 角色守卫
    <plugin>.service.ts     # DTO + 查询 + 业务逻辑
  db/
    schema.ts               # 建表语句（启动时执行）
    seed.ts                  # 演示数据（可选）
apps/admin/
  app/<plugin>/page.tsx     # 页面（'use client' + AppShell）
  lib/types.ts              # 前端类型
  lib/i18n/messages/<chunk>.ts  # 中文词条
  components/shell.tsx      # 侧边栏注册
```

---

## 1. 数据层

### 1.1 建表（迁移）

新增表或字段时，在 `apps/api/src/db/migrations.ts` 的 `MIGRATIONS` 末尾追加一个版本（现有最新为 `004`），而不是只改 `schema.ts`：

```ts
{
  version: '005',
  name: 'suppliers',
  sql: `
CREATE TABLE IF NOT EXISTS supplier (
  id serial PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  email text,
  phone text,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_supplier_enabled ON supplier(enabled);
`,
  downSql: 'DROP TABLE IF EXISTS supplier;',
}
```

注意事项：

- 迁移整段执行（PGlite 用 `exec`，PostgreSQL 用 `query`），因此可以包含多条语句，但**只会执行一次**；已执行版本记录在 `schema_migration`。
- 为了兼容旧库与人工重跑，语句仍建议保持幂等（`IF NOT EXISTS`）。
- 给已有表加字段用可重复执行的 `ALTER TABLE x ADD COLUMN IF NOT EXISTS ...`（参考迁移 `003` 的订单字段），新建关联表参考 `product_collection`。
- `schema.ts` 的 `SCHEMA_SQL` 现在只作为 `001_init` 基线；新增结构请写迁移，不要改基线，否则旧库不会得到更新。
- 主键统一 `serial`，时间统一 `timestamptz`，金额统一以「分」存储的 `integer`，命名为 `*_cents`。
- 嵌入的 PGlite 与外部 PostgreSQL 共用同一份 SQL，避免使用 PGlite 不支持的扩展。

### 1.2 演示数据（可选）

在 `apps/api/src/db/seed.ts` 的 `seedDemoData()` 中，以「目标表为空」作为幂等判据插入样例数据：

```ts
const existing = await db.queryOne<{ count: number }>('SELECT COUNT(*)::int AS count FROM supplier');
if (Number(existing?.count ?? 0) === 0) {
  await db.query(
    `INSERT INTO supplier (code, name, email, enabled) VALUES ($1, $2, $3, true)`,
    ['acme', 'Acme Supply', 'orders@acme.test'],
  );
}
```

服务启动时播种在后台进行（`DbService.onModuleInit` 内 `void this.seed()`），不会阻塞健康检查。`SEED_DEMO_DATA` 默认开发开、生产关。

---

## 2. 后端模块

### 2.1 Service + DTO

DTO 与 Service 放在同一文件即可（仓库现有模块即此约定）。所有字符串字段都要有长度上限，枚举用 `@IsIn` 白名单：

```ts
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { IsBoolean, IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { DbService } from '../db/db.service';
import { iso, num, pagination, searchTerm } from '../common/http';

export class CreateSupplierDto {
  @IsString() @IsNotEmpty() @MaxLength(80) name!: string;
  @IsString() @IsNotEmpty() @MaxLength(40) code!: string;
  @IsOptional() @IsEmail() @MaxLength(160) email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
}

@Injectable()
export class SuppliersService {
  constructor(private readonly db: DbService) {}

  async list(raw: Record<string, unknown>) {
    const { page, pageSize, offset } = pagination(raw);
    const search = searchTerm(raw.search);
    const args: unknown[] = [];
    let whereSql = '';
    if (search) {
      args.push(`%${search}%`);
      whereSql = `WHERE (name ILIKE $1 OR code ILIKE $1 OR email ILIKE $1)`;
    }
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM supplier ${whereSql} ORDER BY created_at DESC, id DESC
       LIMIT $${args.length + 1} OFFSET $${args.length + 2}`,
      [...args, pageSize, offset],
    );
    const total = num(
      (await this.db.queryOne<{ total: number }>(
        `SELECT COUNT(*)::int AS total FROM supplier ${whereSql}`,
        args,
      ))?.total,
    );
    return {
      items: rows.map((row) => this.map(row)),
      total,
      page,
      pageSize,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  private map(row: Record<string, unknown>) {
    return {
      id: num(row.id),
      code: row.code,
      name: row.name,
      email: row.email,
      phone: row.phone,
      enabled: Boolean(row.enabled),
      createdAt: iso(row.created_at),
    };
  }
}
```

硬性要求：

- SQL 一律参数化，禁止字符串拼接用户输入；动态排序必须走白名单映射。
- `LIKE` 前使用 `escapeLike()`；搜索词先过 `searchTerm()`（默认截断 120 字符）。
- 分页统一用 `pagination(raw)`（`pageSize` 5–100，`page` 上限 1000）。
- 多表写入必须放进 `this.db.transaction(async (query) => ...)`，该封装在 PostgreSQL 与 PGlite 下都可用。
- 唯一冲突返回 `ConflictException`，找不到返回 `NotFoundException`，不要回显原始数据库错误。

### 2.2 Controller

```ts
import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { CreateSupplierDto, SuppliersService } from './suppliers.service';
import { Roles } from '../common/decorators';

@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @Get()            list(@Query() query: Record<string, string>) { return this.suppliers.list(query); }
  @Post() @Roles('admin')          create(@Body() dto: CreateSupplierDto) { return this.suppliers.create(dto); }
  @Patch(':id') @Roles('admin')    update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateSupplierDto) { ... }
  @Delete(':id') @Roles('admin')   remove(@Param('id', ParseIntPipe) id: number) { ... }
}
```

- 全局 `JwtAuthGuard` 已注册，读接口不写装饰器即为「登录可读」；写接口必须 `@Roles('admin')`，管理员专属用 `@Roles('superadmin')`。
- 需要当前用户时用 `@CurrentUser() user: AuthUser`。
- 完全公开的接口才使用 `@Public()`（例如健康检查）。

### 2.3 模块注册

```ts
import { Module } from '@nestjs/common';
import { SuppliersController } from './suppliers.controller';
import { SuppliersService } from './suppliers.service';

@Module({ controllers: [SuppliersController], providers: [SuppliersService] })
export class SuppliersModule {}
```

在 `apps/api/src/app.module.ts` 的 `imports` 中加入 `SuppliersModule`。`DbService`、`RedisService`、`QueueService` 由全局模块导出，无需重复 import。

### 2.4 缓存（可选）

列表或统计接口需要缓存时，注入 `CacheService`，用带版本号的 key，写入后在写操作里 `bump`：

```ts
constructor(private readonly cache: CacheService) {}

async summary() {
  const version = await this.cache.version('suppliers');
  return this.cache.remember(`va:suppliers:${version}`, 30, async () => { /* ... */ });
}

// 写操作成功后
await this.cache.bump('suppliers');
```

### 2.5 后台任务（可选）

队列已持久化到 `job_record`，任务在入队时落库，重启后会继续执行，失败按 30s / 60s 退避重试，最终失败可在系统页重试。

```ts
await this.queue.enqueue('supplier.sync', { supplierId: id });
```

插件在自己的 `onModuleInit` 中注册处理器，无需修改 `queue.service.ts`：

```ts
import { Injectable, OnModuleInit } from '@nestjs/common';

@Injectable()
export class SuppliersService implements OnModuleInit {
  constructor(private readonly queue: QueueService) {}

  onModuleInit(): void {
    this.queue.registerHandler('supplier.sync', async (payload) => {
      // payload 来自 enqueue 的第二个参数
    });
  }
}
```

未配置 Redis 时任务在进程内消费；失败会自动重试最多 3 次（处理器抛错即视为失败）。未注册处理器的任务类型会落到 `handle()` 的默认日志分支。参考实现：`apps/api/src/notifications/notifications.service.ts`。

### 2.6 注册插件清单

后台的「插件」页与启动同步都读取 `apps/api/src/plugins/manifests.ts`。新增插件只需在 `PLUGIN_MANIFESTS` 中追加一项，启动时会自动 upsert 到 `plugin` 表（不覆盖运营人员改过的安装/启用状态）：

```ts
{
  key: 'suppliers',
  name: 'Supplier sync',
  description: 'Sync supplier catalogues nightly.',
  version: '1.0.0',
  author: 'Arclight',
  category: 'operations',        // payment / operations / marketing / analytics
  builtin: false,
  defaultInstalled: false,       // 首次写入时的安装/启用状态
  homepage: null,
  permissions: ['catalog:read', 'catalog:write'],
  tables: ['supplier'],
  routePrefix: '/suppliers',
  navigation: [],                // 例如 [{ label: 'Suppliers', href: '/suppliers/', icon: 'truck', section: 'Catalog' }]
  jobTypes: ['supplier.sync'],
  dependencies: [],              // 依赖的插件 key，安装时会校验
  hasPage: true,
  configSchema: [
    { key: 'endpoint', label: 'Endpoint', type: 'text', required: true },
  ],
}
```

`navigation` 声明的入口会通过 `GET /api/plugins/navigation` 下发给管理端，停用插件后自动消失；`configSchema` 会在插件详情抽屉生成配置表单，读取用 `PluginsService.configValues(key)`。若模块需要访问 `PluginsService`，在模块的 `imports` 中加入 `PluginsModule`。

然后让插件自身遵循启用开关：注入 `PluginsService` 并用插件 key 校验，停用后对应功能应当直接拒绝。

```ts
constructor(private readonly plugins: PluginsService) {}

async sync() {
  if (!(await this.plugins.isEnabled('suppliers'))) {
    throw new BadRequestException('The supplier sync plugin is disabled. Enable it on the Plugins page.');
  }
  // ...
}
```

参考实现见 `apps/api/src/cn-payments/cn-payments.service.ts`。

---

## 3. 管理端页面

### 3.1 类型

在 `apps/admin/lib/types.ts` 增加接口，字段命名使用 camelCase，与 API 返回一致：

```ts
export interface Supplier {
  id: number;
  code: string;
  name: string;
  email: string | null;
  phone: string | null;
  enabled: boolean;
  createdAt: string | null;
}
```

### 3.2 页面骨架

新建 `apps/admin/app/suppliers/page.tsx`：

```tsx
'use client';

import { useState } from 'react';
import { AppShell } from '@/components/shell';
import {
  Badge, Button, Card, Drawer, EmptyState, ErrorState, Field, Input,
  PageHeader, Pagination, SearchInput, Table, TableSkeleton, Td, Th,
} from '@/components/ui';
import { api, useApi, useDebounced } from '@/lib/api';
import { useToast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import type { Paginated, Supplier } from '@/lib/types';

function SuppliersContent() {
  const { t } = useI18n();
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search, 300);
  const [page, setPage] = useState(1);

  const query = new URLSearchParams({ search: debounced.trim(), page: String(page), pageSize: '10' });
  const { data, loading, error, refetch } = useApi<Paginated<Supplier>>(`/suppliers?${query}`);

  return (
    <div className="space-y-4">
      <PageHeader title={t('Suppliers')} description={t('Vendors you buy stock from.')} />
      <Card>
        <div className="flex items-center gap-2 p-4">
          <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder={t('Search suppliers…')} />
        </div>
        {error ? <ErrorState message={error} onRetry={refetch} /> : loading && !data ? <TableSkeleton /> : (
          <Table>
            <thead><tr><Th>{t('Name')}</Th><Th>{t('Code')}</Th><Th>{t('Status')}</Th></tr></thead>
            <tbody className="divide-y divide-line">
              {(data?.items ?? []).map((supplier) => (
                <tr key={supplier.id}>
                  <Td>{supplier.name}</Td>
                  <Td className="font-mono text-[12px] text-muted">{supplier.code}</Td>
                  <Td><Badge tone={supplier.enabled ? 'green' : 'gray'} dot>{supplier.enabled ? t('Enabled') : t('Disabled')}</Badge></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {data?.items.length === 0 ? <EmptyState title={t('No suppliers yet')} description={t('Add your first supplier to get started.')} /> : null}
        {data ? <Pagination page={data.page} pageCount={data.pageCount} total={data.total} pageSize={data.pageSize} onPage={setPage} /> : null}
      </Card>
    </div>
  );
}

export default function SuppliersPage() {
  return <AppShell><SuppliersContent /></AppShell>;
}
```

约定：

- 页面必须 `'use client'` 并用 `<AppShell>` 包裹；URL 查询参数用于详情/标签页状态（如 `?id=`、`?tab=`）。
- 数据统一走 `useApi`（自带 loading/error/refetch 与请求取消），变更统一走 `api()`。
- 提示统一走 `useToast()`；金额用 `money()`，日期用 `formatDate()`，状态用 `stateLabel()`。
- 危险操作必须二次确认（`Modal`），列表勾选在筛选/翻页变化时清空。
- 表单控件优先用 `Field`（自动关联 label 与 `aria-describedby`），数值输入用 `NumberInput`（避免小数被取整吞掉）。

### 3.3 导航注册

管理端导航分两部分：核心模块在 `apps/admin/components/shell.tsx` 的 `NAV_SECTIONS` 中维护；插件入口由插件清单的 `navigation` 声明，启动后通过 `GET /api/plugins/navigation` 注入（停用插件即消失）。因此**新增插件不需要改 `shell.tsx`**。

核心页面（非插件）仍按以下方式注册：

1. 在 `NAV_SECTIONS` 对应分组里加一项：

```ts
{ href: '/suppliers/', label: 'Suppliers', icon: 'truck' },
```

2. 在 `PAGE_TITLES` 中加面包屑标题：

```ts
'/suppliers': 'Suppliers',
```

图标必须是 `components/icons.tsx` 已存在的 `IconName`，新增图标请在该文件的 `PATHS` 中补充 path；插件清单里的 `icon` 使用同一套名称。

### 3.4 多语言

1. 新建词条文件 `apps/admin/lib/i18n/messages/suppliers.ts`：

```ts
const messages: Record<string, string> = {
  Suppliers: '供应商',
  'Vendors you buy stock from.': '为你供货的供应商。',
  'Search suppliers…': '搜索供应商…',
  'No suppliers yet': '暂无供应商',
  'Add your first supplier to get started.': '添加第一个供应商即可开始。',
};

export default messages;
```

2. 在 `apps/admin/lib/i18n/messages/index.ts` 中 import 并展开进 `zhMessages`。

规则：

- **英文原文就是 key**，`t('Suppliers')` 在英文环境下直接显示原文；中文缺失时自动回退英文。
- 动态文案用占位符：`t('{count} suppliers', { count: n })`。
- key 用单引号，避免撇号；同一英文词只能有一个中文译法（跨文件重复会互相覆盖）。
- 不要翻译接口返回的数据（名称、编码、邮箱、URL）。

自检脚本（在仓库根目录执行）：

```bash
node -e "const fs=require('fs');const p=fs.readFileSync('apps/admin/app/suppliers/page.tsx','utf8');const d=fs.readFileSync('apps/admin/lib/i18n/messages/suppliers.ts','utf8');const ks=[...new Set([...p.matchAll(/\bt\(\s*'([^']+)'/g)].map(m=>m[1]))];const miss=ks.filter(k=>!d.includes(\"'\"+k+\"'\"));console.log(miss.length?miss:'ALL KEYS COVERED')"
```

---

## 4. 验证

```bash
npm run typecheck      # API + 管理端类型检查
npm run build          # 编译 API + 导出管理端并复制到 dist/public

# 启动一个独立数据目录做冒烟
PGLITE_DIR=/tmp/arclight-plugin PORT=3111 SEED_DEMO_DATA=true node apps/api/dist/main.js

# 登录并调用新接口
curl -s -c /tmp/cj.txt -H 'Content-Type: application/json' \
  -d '{"email":"admin@arclight.dev","password":"admin1234"}' \
  http://localhost:3111/api/auth/login

curl -s -b /tmp/cj.txt http://localhost:3111/api/suppliers
```

检查清单：

- [ ] 未登录访问 `/api/suppliers` 返回 401
- [ ] viewer 访问写接口返回 403
- [ ] 列表分页、搜索、排序正确
- [ ] 新建/编辑的校验错误以 400 返回且消息可读
- [ ] 重复 code 返回 409 而不是 500
- [ ] 页面在英文与中文下文案完整，切换语言立即生效
- [ ] 空态、加载骨架、错误重试状态均可见
- [ ] 移动端宽度下表格可横向滚动、侧边栏可展开

---

## 5. 部署

1. `npm run build` 生成 `apps/api/dist`（含 `public/` 管理端）；
2. 设置 `NODE_ENV=production`、`JWT_SECRET`（≥32 字符）、`PORT`，按需设置 `DATABASE_URL` / `REDIS_URL` / `PGLITE_DIR`；
3. 以 `node apps/api/dist/main.js` 启动，健康检查使用 `/api/health`；
4. 新增表由启动时的 `schema.ts` 自动创建；需要演示数据时显式设置 `SEED_DEMO_DATA=true`；
5. 部署后确认 `/_next/static/*` 返回 JS/CSS，缺失资源返回 404（而不是 HTML）。

---

## 6. 常见问题

| 问题 | 原因与处理 |
| --- | --- |
| 新接口 404 | 忘记在 `app.module.ts` 注册模块，或路由前缀拼写不一致 |
| 写接口一直 403 | 当前账号角色不足；superadmin 会自动放行，admin 需接口声明 `@Roles('admin')` |
| 列表查不到刚插入的数据 | 使用了带版本号的缓存但写操作后没有 `cache.bump()` |
| PGlite 启动报语法错误 | 建表语句中含 `;` 或 `$$` 函数体，`applySchema` 按 `;` 切分导致的截断 |
| 中文界面出现英文 | 词条缺失（回退英文）或该文本来自接口数据 |
| 页面首次加载短暂显示英文 | 语言在 hydration 后从 `localStorage` 恢复，属已知限制 |

---

## 7. 参考实现：支付宝 / 微信支付插件

`apps/api/src/cn-payments/` 是按本文流程落地的完整示例，可作为新增插件时的对照：

| 环节 | 文件 | 要点 |
| --- | --- | --- |
| 数据层 | `db/schema.ts` | `payment_provider_config`（渠道凭证）、`cn_payment_intent`（沙箱支付意图）两张表，随启动自动创建 |
| 种子 | `db/seed.ts` | 渠道配置与两个支付方式（`alipay-qr` / `wechat-pay-qr`）用 `ON CONFLICT DO NOTHING` 无条件插入，保证升级后自动补齐 |
| 服务 | `cn-payments/cn-payments.service.ts` | DTO 校验（金额区间、渠道枚举）、凭证脱敏、状态机（pending → paid）、重复结算拒绝 |
| 路由 | `cn-payments/cn-payments.controller.ts` | 读接口登录可用，写接口 `@Roles('admin')`；`:provider` 走白名单校验 |
| 注册 | `app.module.ts` | `CnPaymentsModule` 与其他业务模块并列 |
| 类型 | `apps/admin/lib/types.ts` | `CnPaymentProvider` / `CnPaymentIntent`，并扩展 `PaymentHandler` 联合类型 |
| 界面 | `apps/admin/app/payments/page.tsx` | 统计卡、渠道卡、配置抽屉、测试支付弹窗、最近记录列表 |
| 多语言 | `lib/i18n/messages/cnPayments.ts` | 独立词条文件，在 `messages/index.ts` 合并 |
| 图标 | `components/icons.tsx` | 新增 `qr` / `copy` / `wallet`，品牌色块用文字「支 / 微」避免使用第三方商标图形 |

验收清单：

1. `npx tsc -p apps/api/tsconfig.json --noEmit` 与 `npx tsc -p apps/admin/tsconfig.json --noEmit` 均无错误；
2. 空库启动后 `GET /api/payment-methods` 含两种新方式，`GET /api/cn-payments/providers` 返回两条已配置渠道；
3. `viewer` 账号调用写接口返回 403；
4. 关闭沙箱后创建支付返回 400，提示需要渠道 SDK；
5. 中文界面下新区块无英文残留（数据内容除外）。
