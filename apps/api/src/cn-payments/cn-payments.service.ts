import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { createHmac, randomBytes } from 'node:crypto';
import { DbService } from '../db/db.service';
import { PluginsService } from '../plugins/plugins.service';
import { iso, num } from '../common/http';
import { config } from '../config';

export const CN_PAYMENT_PROVIDERS = ['alipay', 'wechat-pay'] as const;
export type CnPaymentProvider = (typeof CN_PAYMENT_PROVIDERS)[number];

const INTENT_TTL_MS = 15 * 60 * 1000;

export class UpdateCnProviderDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  appId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  merchantId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  notifyUrl?: string;

  @IsOptional()
  @IsBoolean()
  sandbox?: boolean;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class CreateCnIntentDto {
  @IsIn(CN_PAYMENT_PROVIDERS)
  provider!: CnPaymentProvider;

  @IsInt()
  @Min(1)
  @Max(100000000)
  amountCents!: number;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  orderCode?: string;
}

@Injectable()
export class CnPaymentsService {
  constructor(
    private readonly db: DbService,
    private readonly plugins: PluginsService,
  ) {}

  private mapProvider(row: Record<string, unknown>, usage: Map<string, { total: number; enabled: number }>) {
    const provider = String(row.provider);
    const counts = usage.get(provider) ?? { total: 0, enabled: 0 };
    const appId = (row.app_id as string | null) ?? '';
    const merchantId = (row.merchant_id as string | null) ?? '';
    return {
      provider,
      displayName: row.display_name,
      appId,
      merchantId,
      notifyUrl: (row.notify_url as string | null) ?? '',
      sandbox: Boolean(row.sandbox),
      enabled: Boolean(row.enabled),
      configured: Boolean(appId.trim() && merchantId.trim()),
      methodCount: counts.total,
      enabledMethodCount: counts.enabled,
      updatedAt: iso(row.updated_at),
    };
  }

  private mapIntent(row: Record<string, unknown>) {
    return {
      id: num(row.id),
      provider: row.provider,
      orderCode: row.order_code,
      amountCents: num(row.amount_cents),
      currency: row.currency,
      status: row.status,
      qrPayload: row.qr_payload,
      signature: row.signature,
      expiresAt: iso(row.expires_at),
      paidAt: iso(row.paid_at),
      createdAt: iso(row.created_at),
    };
  }

  async providers() {
    const [configs, usageRows] = await Promise.all([
      this.db.query<Record<string, unknown>>(
        'SELECT * FROM payment_provider_config ORDER BY id ASC',
      ),
      this.db.query<Record<string, unknown>>(
        `SELECT handler, COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE enabled)::int AS enabled
         FROM payment_method GROUP BY handler`,
      ),
    ]);
    const usage = new Map<string, { total: number; enabled: number }>();
    for (const row of usageRows) {
      usage.set(String(row.handler), { total: num(row.total), enabled: num(row.enabled) });
    }
    return { items: configs.map((row) => this.mapProvider(row, usage)) };
  }

  async updateProvider(provider: string, dto: UpdateCnProviderDto) {
    if (!CN_PAYMENT_PROVIDERS.includes(provider as CnPaymentProvider)) {
      throw new NotFoundException('Unknown payment provider');
    }
    const existing = await this.db.queryOne(
      'SELECT id FROM payment_provider_config WHERE provider = $1',
      [provider],
    );
    if (!existing) throw new NotFoundException('Unknown payment provider');

    const sets: string[] = [];
    const args: unknown[] = [];
    const assign = (column: string, value: unknown) => {
      args.push(value);
      sets.push(`${column} = $${args.length}`);
    };
    if (dto.appId !== undefined) assign('app_id', dto.appId.trim());
    if (dto.merchantId !== undefined) assign('merchant_id', dto.merchantId.trim());
    if (dto.notifyUrl !== undefined) assign('notify_url', dto.notifyUrl.trim());
    if (dto.sandbox !== undefined) assign('sandbox', dto.sandbox);
    if (dto.enabled !== undefined) assign('enabled', dto.enabled);

    if (sets.length > 0) {
      sets.push('updated_at = now()');
      args.push(provider);
      await this.db.query(
        `UPDATE payment_provider_config SET ${sets.join(', ')} WHERE provider = $${args.length}`,
        args,
      );
    }
    const row = await this.db.queryOne<Record<string, unknown>>(
      'SELECT * FROM payment_provider_config WHERE provider = $1',
      [provider],
    );
    const usageRow = await this.db.queryOne<Record<string, unknown>>(
      `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE enabled)::int AS enabled
       FROM payment_method WHERE handler = $1`,
      [provider],
    );
    const usage = new Map([
      [provider, { total: num(usageRow?.total), enabled: num(usageRow?.enabled) }],
    ]);
    return this.mapProvider(row!, usage);
  }

  async intents(limit = 8) {
    const rows = await this.db.query<Record<string, unknown>>(
      'SELECT * FROM cn_payment_intent ORDER BY created_at DESC, id DESC LIMIT $1',
      [Math.min(50, Math.max(1, Math.floor(limit)))],
    );
    return { items: rows.map((row) => this.mapIntent(row)) };
  }

  async createIntent(dto: CreateCnIntentDto) {
    if (!(await this.plugins.isEnabled('cn-payments'))) {
      throw new BadRequestException('The Alipay / WeChat Pay plugin is disabled. Enable it on the Plugins page.');
    }
    const provider = await this.db.queryOne<Record<string, unknown>>(
      'SELECT * FROM payment_provider_config WHERE provider = $1',
      [dto.provider],
    );
    if (!provider) throw new NotFoundException('Unknown payment provider');
    if (!provider.enabled) {
      throw new BadRequestException('This provider is disabled. Enable it before creating a payment.');
    }
    if (!String(provider.app_id ?? '').trim() || !String(provider.merchant_id ?? '').trim()) {
      throw new BadRequestException(
        'Add the App ID and merchant ID for this provider before creating a payment.',
      );
    }
    if (!provider.sandbox) {
      throw new BadRequestException(
        'Live payments require the provider SDK and signed certificates. This build only issues sandbox intents.',
      );
    }

    const orderCode = dto.orderCode?.trim() || `CN-${randomBytes(4).toString('hex').toUpperCase()}`;
    const expiresAt = new Date(Date.now() + INTENT_TTL_MS).toISOString();
    const qrPayload =
      dto.provider === 'alipay'
        ? `https://openapi.alipay.com/gateway.do?app_id=${encodeURIComponent(
            String(provider.app_id),
          )}&method=alipay.trade.precreate&out_trade_no=${encodeURIComponent(orderCode)}&total_amount=${(
            dto.amountCents / 100
          ).toFixed(2)}&sandbox=true`
        : `weixin://wxpay/bizpayurl?pr=${createHmac('sha256', config.jwtSecret)
            .update(`${orderCode}:${dto.amountCents}`)
            .digest('hex')
            .slice(0, 16)}`;

    const signature = createHmac('sha256', config.jwtSecret)
      .update(`${dto.provider}|${orderCode}|${dto.amountCents}|${expiresAt}`)
      .digest('hex')
      .slice(0, 24);

    const row = await this.db.queryOne<Record<string, unknown>>(
      `INSERT INTO cn_payment_intent
         (provider, order_code, amount_cents, currency, status, qr_payload, signature, expires_at)
       VALUES ($1, $2, $3, 'CNY', 'pending', $4, $5, $6) RETURNING *`,
      [dto.provider, orderCode, dto.amountCents, qrPayload, signature, expiresAt],
    );
    return this.mapIntent(row!);
  }

  async simulatePaid(id: number) {
    const row = await this.db.queryOne<Record<string, unknown>>(
      `UPDATE cn_payment_intent SET status = 'paid', paid_at = now()
       WHERE id = $1 AND status = 'pending' AND expires_at > now() RETURNING *`,
      [id],
    );
    if (!row) {
      throw new BadRequestException('Only pending, unexpired intents can be marked as paid.');
    }
    return this.mapIntent(row);
  }
}
