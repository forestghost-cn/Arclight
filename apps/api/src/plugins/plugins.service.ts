import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { IsBoolean } from 'class-validator';
import { DbService } from '../db/db.service';
import { QueueService } from '../infra/queue.service';
import { ChannelsService } from '../channels/channels.service';
import { iso, num } from '../common/http';
import type { AuthUser } from '../common/decorators';
import { PLUGIN_MANIFESTS, type PluginConfigField, type PluginManifest } from './manifests';

export class SetPluginEnabledDto {
  @IsBoolean()
  enabled!: boolean;
}

export const CSV_EXPORT_JOB_TYPE = 'csv.export';

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

@Injectable()
export class PluginsService implements OnModuleInit {
  constructor(
    private readonly db: DbService,
    private readonly queue: QueueService,
    private readonly channels: ChannelsService,
  ) {}

  onModuleInit(): void {
    // Manifests are the source of truth for plugin metadata; rows are upserted
    // on boot without ever touching operator state (installed/enabled).
    void this.syncManifests().catch((error: Error) => {
      // The database may still be migrating; the next boot fills the gaps.
      console.warn(`Plugin manifest sync skipped: ${error.message}`);
    });
    // Exports run on the queue so a large order table never blocks a request.
    this.queue.registerHandler(CSV_EXPORT_JOB_TYPE, async (payload) => {
      // Queue workers run outside a request, so the channel travels in the job.
      const channel = payload.channelId
        ? { id: num(payload.channelId) }
        : await this.channels.defaultChannel();
      const { csv, rowCount } = await this.buildOrdersCsv(channel.id);
      const name = `orders-${new Date().toISOString().slice(0, 10)}.csv`;
      await this.db.query(
        `INSERT INTO export_file (name, content, row_count, created_by)
         VALUES ($1, $2, $3, $4)`,
        [name, csv, rowCount, String(payload.createdBy ?? 'system')],
      );
    });
  }

  private async syncManifests(): Promise<void> {
    await this.db.ready();
    for (const manifest of PLUGIN_MANIFESTS) {
      await this.db.query(
        `INSERT INTO plugin (key, name, description, version, author, category, builtin,
           installed, enabled, installed_at, homepage, permissions, dependencies, route_prefix,
           has_page, config_schema, navigation, job_types)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, CASE WHEN $8 THEN now() ELSE NULL END,
           $9, $10, $11, $12, $13, $14, $15, $16)
         ON CONFLICT (key) DO UPDATE SET
           name = EXCLUDED.name,
           description = EXCLUDED.description,
           version = EXCLUDED.version,
           author = EXCLUDED.author,
           category = EXCLUDED.category,
           builtin = EXCLUDED.builtin,
           homepage = EXCLUDED.homepage,
           permissions = EXCLUDED.permissions,
           dependencies = EXCLUDED.dependencies,
           route_prefix = EXCLUDED.route_prefix,
           has_page = EXCLUDED.has_page,
           config_schema = EXCLUDED.config_schema,
           navigation = EXCLUDED.navigation,
           job_types = EXCLUDED.job_types`,
        [
          manifest.key,
          manifest.name,
          manifest.description,
          manifest.version,
          manifest.author,
          manifest.category,
          manifest.builtin,
          manifest.defaultInstalled,
          manifest.homepage,
          manifest.permissions.join(','),
          manifest.dependencies.join(','),
          manifest.routePrefix,
          manifest.hasPage,
          JSON.stringify(manifest.configSchema),
          JSON.stringify(manifest.navigation),
          manifest.jobTypes.join(','),
        ],
      );
    }
  }

  private manifestFor(key: string): PluginManifest | null {
    return PLUGIN_MANIFESTS.find((manifest) => manifest.key === key) ?? null;
  }

  /** Reads stored plugin configuration as a plain key/value map. */
  async configValues(key: string): Promise<Record<string, string>> {
    const rows = await this.db.query<{ key: string; value: string }>(
      'SELECT key, value FROM plugin_config WHERE plugin_key = $1',
      [key],
    );
    return Object.fromEntries(rows.map((row) => [row.key, row.value]));
  }

  async getConfig(key: string) {
    const plugin = await this.get(key);
    const manifest = this.manifestFor(key);
    return {
      pluginKey: plugin.key,
      schema: manifest?.configSchema ?? [],
      values: await this.configValues(key),
    };
  }

  async setConfig(key: string, values: Record<string, string>, user: AuthUser) {
    await this.get(key);
    const manifest = this.manifestFor(key);
    if (!manifest) throw new BadRequestException('This plugin does not declare a configuration schema');
    const normalized: Record<string, string> = {};
    for (const field of manifest.configSchema) {
      const raw = values[field.key];
      if (raw === undefined) continue;
      normalized[field.key] = this.validateConfigField(field, raw);
    }
    for (const field of manifest.configSchema) {
      if (field.required && !normalized[field.key] && !field.defaultValue) {
        throw new BadRequestException(`${field.label} is required`);
      }
    }
    for (const [configKey, value] of Object.entries(normalized)) {
      await this.db.query(
        `INSERT INTO plugin_config (plugin_key, key, value, updated_at) VALUES ($1, $2, $3, now())
         ON CONFLICT (plugin_key, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [key, configKey, value],
      );
    }
    await this.db.query(
      `INSERT INTO audit_log (actor, action, entity, entity_id, detail)
       VALUES ($1, 'plugin.config.updated', 'plugin', $2, $3)`,
      [user.email, key, JSON.stringify(normalized)],
    );
    return this.getConfig(key);
  }

  private validateConfigField(field: PluginConfigField, raw: string): string {
    const value = String(raw ?? '').trim();
    if (field.type === 'number' && value && !Number.isFinite(Number(value))) {
      throw new BadRequestException(`${field.label} must be a number`);
    }
    if (field.type === 'boolean' && value && !['true', 'false'].includes(value)) {
      throw new BadRequestException(`${field.label} must be true or false`);
    }
    if (field.type === 'select' && value && field.options && !field.options.includes(value)) {
      throw new BadRequestException(`${field.label} must be one of ${field.options.join(', ')}`);
    }
    return value;
  }

  /** Navigation entries contributed by installed and enabled plugins. */
  async navigation() {
    const rows = await this.db.query<{ key: string; navigation: string; name: string }>(
      `SELECT key, navigation, name FROM plugin WHERE installed = true AND enabled = true`,
    );
    const sections = new Map<string, Array<{ href: string; label: string; icon: string; pluginKey: string }>>();
    for (const row of rows) {
      let items: Array<{ href: string; label: string; icon: string; section?: string }> = [];
      try {
        items = JSON.parse(row.navigation || '[]');
      } catch {
        items = [];
      }
      for (const item of items) {
        const section = item.section || 'Plugins';
        const list = sections.get(section) ?? [];
        list.push({ href: item.href, label: item.label, icon: item.icon, pluginKey: row.key });
        sections.set(section, list);
      }
    }
    return {
      sections: [...sections.entries()].map(([label, items]) => ({ label, items })),
    };
  }

  private map(row: Record<string, unknown>) {
    const split = (value: unknown) =>
      String(value ?? '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    let navigation: Array<Record<string, unknown>> = [];
    try {
      navigation = JSON.parse(String(row.navigation ?? '[]')) as Array<Record<string, unknown>>;
    } catch {
      navigation = [];
    }
    let configSchema: Array<Record<string, unknown>> = [];
    try {
      configSchema = JSON.parse(String(row.config_schema ?? '[]')) as Array<Record<string, unknown>>;
    } catch {
      configSchema = [];
    }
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
      homepage: row.homepage ?? null,
      permissions: split(row.permissions),
      dependencies: split(row.dependencies),
      routePrefix: row.route_prefix ?? null,
      hasPage: Boolean(row.has_page),
      jobTypes: split(row.job_types),
      navigation,
      configSchema,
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
    if (plugin.dependencies.length > 0) {
      const installed = await this.db.query<{ key: string }>(
        `SELECT key FROM plugin WHERE installed = true AND key IN (${plugin.dependencies
          .map((_, index) => `$${index + 1}`)
          .join(', ')})`,
        plugin.dependencies,
      );
      const installedKeys = new Set(installed.map((row) => row.key));
      const missing = plugin.dependencies.filter((dependency) => !installedKeys.has(dependency));
      if (missing.length > 0) {
        throw new BadRequestException(`Install the dependencies first: ${missing.join(', ')}`);
      }
    }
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

  /** Queues an order export and returns the job, so the request stays fast. */
  async enqueueOrdersExport(user: AuthUser) {
    if (!(await this.isEnabled('csv-export'))) {
      throw new BadRequestException('The CSV export plugin is not enabled');
    }
    const job = await this.queue.enqueue(CSV_EXPORT_JOB_TYPE, {
      createdBy: user.email,
      channelId: await this.channels.activeId(),
    });
    return job;
  }

  async listExports() {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT id, name, row_count, created_by, created_at
       FROM export_file ORDER BY created_at DESC, id DESC LIMIT 20`,
    );
    const jobs = await this.db.query<Record<string, unknown>>(
      `SELECT id, status, attempts, last_error, created_at, finished_at
       FROM job_record WHERE type = $1 ORDER BY created_at DESC LIMIT 10`,
      [CSV_EXPORT_JOB_TYPE],
    );
    return {
      items: rows.map((row) => ({
        id: num(row.id),
        name: row.name,
        rowCount: num(row.row_count),
        createdBy: row.created_by,
        createdAt: iso(row.created_at),
      })),
      jobs: jobs.map((row) => ({
        id: row.id,
        status: row.status,
        attempts: num(row.attempts),
        lastError: row.last_error,
        createdAt: iso(row.created_at),
        finishedAt: iso(row.finished_at),
      })),
    };
  }

  async readExport(id: number) {
    const row = await this.db.queryOne<{
      name: string;
      content: string;
      content_type: string;
    }>('SELECT name, content, content_type FROM export_file WHERE id = $1', [id]);
    if (!row) throw new NotFoundException('Export not found');
    return row;
  }

  async exportOrdersCsv(): Promise<string> {
    if (!(await this.isEnabled('csv-export'))) {
      throw new BadRequestException('The CSV export plugin is not enabled');
    }
    const { csv } = await this.buildOrdersCsv(await this.channels.activeId());
    return csv;
  }

  private async buildOrdersCsv(channelId: number): Promise<{ csv: string; rowCount: number }> {
    const config = await this.configValues('csv-export');
    const includeEmail = config.includeCustomerEmail !== 'false';
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT o.code, o.state, o.payment_state, o.fulfillment_state,
              o.subtotal_cents, o.shipping_cents, o.tax_cents, o.total_cents,
              o.currency, o.placed_at, c.email, c.first_name, c.last_name
       FROM shop_order o
       LEFT JOIN customer c ON c.id = o.customer_id
       WHERE o.channel_id = $1
       ORDER BY o.placed_at DESC NULLS LAST, o.id DESC`,
      [channelId],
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
      ...(includeEmail ? ['customer_email'] : []),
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
          ...(includeEmail ? [csvCell(row.email)] : []),
          csvCell([row.first_name, row.last_name].filter(Boolean).join(' ')),
        ].join(','),
      );
    }
    return { csv: `${lines.join('\n')}\n`, rowCount: rows.length };
  }
}
