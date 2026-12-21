import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { IsBoolean } from 'class-validator';
import { DbService } from '../db/db.service';
import { iso, num } from '../common/http';

export class SetPluginEnabledDto {
  @IsBoolean()
  enabled!: boolean;
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

@Injectable()
export class PluginsService {
  constructor(private readonly db: DbService) {}

  private map(row: Record<string, unknown>) {
    return {
      id: num(row.id),
      key: row.key,
      name: row.name,
      description: row.description,
      version: row.version,
      author: row.author,
      category: row.category,
      builtin: Boolean(row.builtin),
      installed: Boolean(row.installed),
      enabled: Boolean(row.enabled),
      installedAt: iso(row.installed_at),
      createdAt: iso(row.created_at),
    };
  }

  async list() {
    const rows = await this.db.query<Record<string, unknown>>(
      'SELECT * FROM plugin ORDER BY builtin DESC, category ASC, name ASC',
    );
    const items = rows.map((row) => this.map(row));
    return {
      items,
      counts: {
        total: items.length,
        installed: items.filter((item) => item.installed).length,
        enabled: items.filter((item) => item.enabled).length,
        available: items.filter((item) => !item.installed).length,
      },
    };
  }

  async get(key: string) {
    const row = await this.db.queryOne<Record<string, unknown>>(
      'SELECT * FROM plugin WHERE key = $1',
      [key],
    );
    if (!row) throw new NotFoundException('Unknown plugin');
    return this.map(row);
  }

  async install(key: string) {
    const plugin = await this.get(key);
    if (plugin.installed) throw new BadRequestException('Plugin is already installed');
    const row = await this.db.queryOne<Record<string, unknown>>(
      `UPDATE plugin SET installed = true, enabled = true, installed_at = now()
       WHERE key = $1 RETURNING *`,
      [key],
    );
    return this.map(row!);
  }

  async uninstall(key: string) {
    const plugin = await this.get(key);
    if (plugin.builtin) throw new BadRequestException('Built-in plugins cannot be uninstalled');
    if (!plugin.installed) throw new BadRequestException('Plugin is not installed');
    const row = await this.db.queryOne<Record<string, unknown>>(
      `UPDATE plugin SET installed = false, enabled = false, installed_at = NULL
       WHERE key = $1 RETURNING *`,
      [key],
    );
    return this.map(row!);
  }

  async setEnabled(key: string, enabled: boolean) {
    const plugin = await this.get(key);
    if (!plugin.installed) throw new BadRequestException('Install the plugin before enabling it');
    const row = await this.db.queryOne<Record<string, unknown>>(
      'UPDATE plugin SET enabled = $2 WHERE key = $1 RETURNING *',
      [key, enabled],
    );
    return this.map(row!);
  }

  async isEnabled(key: string): Promise<boolean> {
    const row = await this.db.queryOne<{ enabled: boolean }>(
      'SELECT enabled FROM plugin WHERE key = $1',
      [key],
    );
    return Boolean(row?.enabled);
  }

  async exportOrdersCsv(): Promise<string> {
    if (!(await this.isEnabled('csv-export'))) {
      throw new BadRequestException('The CSV export plugin is not enabled');
    }
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT o.code, o.state, o.payment_state, o.fulfillment_state,
              o.subtotal_cents, o.shipping_cents, o.tax_cents, o.total_cents,
              o.currency, o.placed_at, c.email, c.first_name, c.last_name
       FROM shop_order o
       LEFT JOIN customer c ON c.id = o.customer_id
       ORDER BY o.placed_at DESC NULLS LAST, o.id DESC
       LIMIT 1000`,
    );
    const header = [
      'code',
      'state',
      'payment_state',
      'fulfillment_state',
      'subtotal',
      'shipping',
      'tax',
      'total',
      'currency',
      'placed_at',
      'customer_email',
      'customer_name',
    ];
    const lines = [header.join(',')];
    for (const row of rows) {
      lines.push(
        [
          csvCell(row.code),
          csvCell(row.state),
          csvCell(row.payment_state),
          csvCell(row.fulfillment_state),
          csvCell((num(row.subtotal_cents) / 100).toFixed(2)),
          csvCell((num(row.shipping_cents) / 100).toFixed(2)),
          csvCell((num(row.tax_cents) / 100).toFixed(2)),
          csvCell((num(row.total_cents) / 100).toFixed(2)),
          csvCell(row.currency),
          csvCell(iso(row.placed_at)),
          csvCell(row.email),
          csvCell([row.first_name, row.last_name].filter(Boolean).join(' ')),
        ].join(','),
      );
    }
    return `${lines.join('\n')}\n`;
  }
}
