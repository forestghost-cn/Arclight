import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DbService } from '../db/db.service';
import { RedisService } from '../infra/redis.service';
import { QueueService } from '../infra/queue.service';
import { NotificationsService } from '../notifications/notifications.service';
import { hashPassword } from '../auth/password';
import { iso, num } from '../common/http';
import { AuthUser } from '../common/decorators';

const ROLES = ['superadmin', 'admin', 'viewer'] as const;

@Injectable()
export class SettingsService {
  constructor(
    private readonly db: DbService,
    private readonly redis: RedisService,
    private readonly queue: QueueService,
    private readonly notifications: NotificationsService,
  ) {}

  async listUsers() {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT id, email, first_name, last_name, role, status, last_login_at, created_at
       FROM admin_user ORDER BY created_at ASC`,
    );
    return {
      items: rows.map((row) => ({
        id: num(row.id),
        email: row.email,
        firstName: row.first_name,
        lastName: row.last_name,
        name: `${row.first_name} ${row.last_name}`,
        role: row.role,
        status: row.status,
        lastLoginAt: iso(row.last_login_at),
        createdAt: iso(row.created_at),
      })),
      roles: ROLES,
    };
  }

  async createUser(dto: {
    email: string;
    firstName: string;
    lastName: string;
    role: string;
    password: string;
  }) {
    if (!ROLES.includes(dto.role as (typeof ROLES)[number])) {
      throw new BadRequestException('Unknown role');
    }
    const email = dto.email.trim().toLowerCase();
    const existing = await this.db.queryOne('SELECT id FROM admin_user WHERE lower(email) = $1', [email]);
    if (existing) throw new ConflictException('An administrator with this email already exists');
    const row = await this.db.queryOne<{ id: number }>(
      `INSERT INTO admin_user (email, password_hash, first_name, last_name, role, status)
       VALUES ($1, $2, $3, $4, $5, 'active') RETURNING id`,
      [email, hashPassword(dto.password), dto.firstName, dto.lastName, dto.role],
    );
    // The invite itself is queued: a mail outage must not block account creation.
    await this.notifications
      .sendTemplate('admin-invite', email, {
        name: `${dto.firstName} ${dto.lastName}`.trim(),
        email,
      })
      .catch(() => undefined);
    const users = await this.listUsers();
    return users.items.find((user) => user.id === num(row?.id));
  }

  async updateUser(
    id: number,
    dto: { firstName?: string; lastName?: string; role?: string; status?: string; password?: string },
  ) {
    const existing = await this.db.queryOne<Record<string, unknown>>(
      'SELECT * FROM admin_user WHERE id = $1',
      [id],
    );
    if (!existing) throw new NotFoundException('Administrator not found');
    if (dto.role && !ROLES.includes(dto.role as (typeof ROLES)[number])) {
      throw new BadRequestException('Unknown role');
    }
    if (existing.role === 'superadmin' && (dto.role !== undefined || dto.status === 'disabled')) {
      const admins = await this.db.query<{ count: number }>(
        `SELECT COUNT(*)::int AS count FROM admin_user WHERE role = 'superadmin' AND status = 'active'`,
      );
      if (num(admins[0]?.count) <= 1) {
        throw new BadRequestException('At least one active superadmin must remain');
      }
    }

    const sets: string[] = [];
    const args: unknown[] = [];
    const assign = (column: string, value: unknown) => {
      args.push(value);
      sets.push(`${column} = $${args.length}`);
    };
    if (dto.firstName !== undefined) assign('first_name', dto.firstName);
    if (dto.lastName !== undefined) assign('last_name', dto.lastName);
    if (dto.role !== undefined) assign('role', dto.role);
    if (dto.status !== undefined) assign('status', dto.status);
    if (dto.password) assign('password_hash', hashPassword(dto.password));
    if (sets.length > 0) {
      args.push(id);
      await this.db.query(`UPDATE admin_user SET ${sets.join(', ')} WHERE id = $${args.length}`, args);
    }
    const users = await this.listUsers();
    return users.items.find((user) => user.id === id);
  }

  async deleteUser(id: number, currentUser: AuthUser) {
    if (id === currentUser.id) {
      throw new BadRequestException('You cannot delete your own account');
    }
    const target = await this.db.queryOne<{ role: string }>(
      'SELECT role FROM admin_user WHERE id = $1',
      [id],
    );
    if (!target) throw new NotFoundException('Administrator not found');
    if (target.role === 'superadmin') {
      const admins = await this.db.query<{ count: number }>(
        `SELECT COUNT(*)::int AS count FROM admin_user WHERE role = 'superadmin' AND status = 'active'`,
      );
      if (num(admins[0]?.count) <= 1) {
        throw new BadRequestException('At least one active superadmin must remain');
      }
    }
    await this.db.query('DELETE FROM admin_user WHERE id = $1', [id]);
    return { ok: true };
  }

  async listChannels() {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT c.*, (SELECT COUNT(*)::int FROM product) AS product_count
       FROM channel c ORDER BY c.id ASC`,
    );
    return {
      items: rows.map((row) => ({
        id: num(row.id),
        code: row.code,
        name: row.name,
        currency: row.currency,
        defaultLanguage: row.default_language,
        taxIncluded: row.tax_included,
        supportEmail: row.support_email,
        description: row.description,
        productCount: num(row.product_count),
        createdAt: iso(row.created_at),
      })),
    };
  }

  async updateChannel(
    id: number,
    dto: {
      name?: string;
      currency?: string;
      defaultLanguage?: string;
      taxIncluded?: boolean;
      supportEmail?: string;
      description?: string;
    },
  ) {
    const existing = await this.db.queryOne('SELECT id FROM channel WHERE id = $1', [id]);
    if (!existing) throw new NotFoundException('Channel not found');
    const sets: string[] = [];
    const args: unknown[] = [];
    const assign = (column: string, value: unknown) => {
      args.push(value);
      sets.push(`${column} = $${args.length}`);
    };
    if (dto.name !== undefined) assign('name', dto.name);
    if (dto.currency !== undefined) assign('currency', dto.currency.toUpperCase());
    if (dto.defaultLanguage !== undefined) assign('default_language', dto.defaultLanguage);
    if (dto.taxIncluded !== undefined) assign('tax_included', dto.taxIncluded);
    if (dto.supportEmail !== undefined) assign('support_email', dto.supportEmail);
    if (dto.description !== undefined) assign('description', dto.description);
    if (sets.length > 0) {
      args.push(id);
      await this.db.query(`UPDATE channel SET ${sets.join(', ')} WHERE id = $${args.length}`, args);
    }
    const channels = await this.listChannels();
    return channels.items.find((channel) => channel.id === id);
  }

  async systemStatus() {
    const [products, customers, orders, users, queue, failedJobs, migrations] = await Promise.all([
      this.db.queryOne<{ count: number }>('SELECT COUNT(*)::int AS count FROM product'),
      this.db.queryOne<{ count: number }>('SELECT COUNT(*)::int AS count FROM customer'),
      this.db.queryOne<{ count: number }>('SELECT COUNT(*)::int AS count FROM shop_order'),
      this.db.queryOne<{ count: number }>('SELECT COUNT(*)::int AS count FROM admin_user'),
      this.queue.stats(),
      this.queue.failedJobs(10),
      this.db.migrations(),
    ]);
    return {
      database: {
        driver: this.db.driver,
        connected: await this.db.ping(),
      },
      redis: this.redis.status(),
      queue: { ...queue, failedJobs },
      migrations,
      counts: {
        products: num(products?.count),
        customers: num(customers?.count),
        orders: num(orders?.count),
        administrators: num(users?.count),
      },
      runtime: {
        node: process.version,
        uptimeSeconds: Math.floor(process.uptime()),
        memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
        env: process.env.NODE_ENV || 'development',
      },
    };
  }

  /** Re-queues a failed background job so an operator can recover it. */
  async retryJob(id: string) {
    const job = await this.queue.retry(id);
    if (!job) throw new NotFoundException('Job not found');
    return job;
  }

  async globalSettings() {    const rows = await this.db.query<Record<string, unknown>>(
      'SELECT key, value, updated_at FROM global_setting ORDER BY key ASC',
    );
    const settings: Record<string, string> = {};
    for (const row of rows) settings[String(row.key)] = String(row.value);
    return {
      settings,
      items: rows.map((row) => ({
        key: row.key,
        value: row.value,
        updatedAt: iso(row.updated_at),
      })),
    };
  }

  async updateGlobalSettings(dto: Record<string, string | undefined>) {
    for (const [key, value] of Object.entries(dto)) {
      if (value === undefined) continue;
      await this.db.query(
        `INSERT INTO global_setting (key, value, updated_at) VALUES ($1, $2, now())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [key, value],
      );
    }
    return this.globalSettings();
  }

  roles() {
    return {
      items: [
        {
          id: 'superadmin',
          name: 'Superadmin',
          description: 'Unrestricted access to every module, including administrators and system tools.',
          permissions: ['All permissions'],
        },
        {
          id: 'admin',
          name: 'Admin',
          description: 'Can manage products, orders, customers and settings, but cannot change roles.',
          permissions: ['Read catalog', 'Update catalog', 'Read & update orders', 'Read & update customers'],
        },
        {
          id: 'viewer',
          name: 'Viewer',
          description: 'Read-only access to dashboards, orders, products and customers.',
          permissions: ['Read catalog', 'Read orders', 'Read customers'],
        },
      ],
    };
  }
}
