import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { CacheService } from '../infra/cache.service';
import { ChannelsService } from '../channels/channels.service';
import { CustomFieldsService } from '../custom-fields/custom-fields.service';
import { escapeLike, iso, num, pagination, searchTerm } from '../common/http';
import { CreateCustomerDto, UpdateCustomerDto } from './customers.dto';

@Injectable()
export class CustomersService {
  constructor(
    private readonly db: DbService,
    private readonly cache: CacheService,
    private readonly channels: ChannelsService,
    private readonly customFields: CustomFieldsService,
  ) {}

  async list(raw: Record<string, unknown>) {
    const { page, pageSize, offset } = pagination(raw);
    const channelId = await this.channels.activeId();
    const search = searchTerm(raw.search);
    const where: string[] = [];
    const args: unknown[] = [];
    if (search) {
      args.push(`%${escapeLike(search)}%`);
      where.push(
        `(c.email ILIKE $${args.length} OR c.first_name ILIKE $${args.length}
          OR c.last_name ILIKE $${args.length})`,
      );
    }
    const groupId = num(raw.groupId, 0);
    if (groupId > 0) {
      args.push(groupId);
      where.push(
        `EXISTS (SELECT 1 FROM customer_group_member gm
                 WHERE gm.customer_id = c.id AND gm.group_id = $${args.length})`,
      );
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT c.id, c.email, c.first_name, c.last_name, c.phone, c.created_at,
              COALESCE(o.order_count, 0)::int AS order_count,
              COALESCE(o.total_spent, 0)::bigint AS total_spent,
              o.last_order_at,
              COALESCE(g.group_names, '') AS group_names
       FROM customer c
       LEFT JOIN (
         SELECT customer_id, COUNT(*) AS order_count,
                SUM(total_cents) FILTER (WHERE state <> 'Cancelled') AS total_spent,
                MAX(placed_at) AS last_order_at
         FROM shop_order WHERE channel_id = $${args.length + 1} GROUP BY customer_id
       ) o ON o.customer_id = c.id
       LEFT JOIN (
         SELECT m.customer_id, string_agg(g.name, ', ' ORDER BY g.name) AS group_names
         FROM customer_group_member m
         JOIN customer_group g ON g.id = m.group_id
         GROUP BY m.customer_id
       ) g ON g.customer_id = c.id
       ${whereSql}
       ORDER BY c.created_at DESC
       LIMIT $${args.length + 2} OFFSET $${args.length + 3}`,
      [...args, channelId, pageSize, offset],
    );
    const totalRow = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM customer c ${whereSql}`,
      args,
    );
    const total = num(totalRow?.total);

    return {
      items: rows.map((row) => ({
        id: num(row.id),
        email: row.email,
        firstName: row.first_name,
        lastName: row.last_name,
        name: `${row.first_name} ${row.last_name}`,
        phone: row.phone,
        orderCount: num(row.order_count),
        totalSpentCents: num(row.total_spent),
        lastOrderAt: iso(row.last_order_at),
        groups: String(row.group_names ?? '')
          .split(', ')
          .filter(Boolean),
        createdAt: iso(row.created_at),
      })),
      total,
      page,
      pageSize,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async getCustomer(id: number) {
    const channelId = await this.channels.activeId();
    const row = await this.db.queryOne<Record<string, unknown>>(
      `SELECT c.*, COUNT(o.id)::int AS order_count,
              COALESCE(SUM(o.total_cents) FILTER (WHERE o.state <> 'Cancelled'), 0)::bigint AS total_spent
       FROM customer c LEFT JOIN shop_order o ON o.customer_id = c.id AND o.channel_id = $2
       WHERE c.id = $1 GROUP BY c.id`,
      [id, channelId],
    );
    if (!row) throw new NotFoundException('Customer not found');

    const addresses = await this.db.query<Record<string, unknown>>(
      'SELECT * FROM customer_address WHERE customer_id = $1 ORDER BY is_default DESC, id ASC',
      [id],
    );
    const orders = await this.db.query<Record<string, unknown>>(
      `SELECT id, code, state, total_cents, placed_at FROM shop_order
       WHERE customer_id = $1 AND channel_id = $2
       ORDER BY placed_at DESC NULLS LAST LIMIT 20`,
      [id, channelId],
    );
    const groups = await this.db.query<Record<string, unknown>>(
      `SELECT g.id, g.name FROM customer_group_member m
       JOIN customer_group g ON g.id = m.group_id
       WHERE m.customer_id = $1 ORDER BY g.name ASC`,
      [id],
    );

    return {
      id: num(row.id),
      email: row.email,
      firstName: row.first_name,
      lastName: row.last_name,
      name: `${row.first_name} ${row.last_name}`,
      phone: row.phone,
      createdAt: iso(row.created_at),
      orderCount: num(row.order_count),
      totalSpentCents: num(row.total_spent),
      addresses: addresses.map((address) => ({
        id: num(address.id),
        fullName: address.full_name,
        street: address.street,
        city: address.city,
        province: address.province,
        postalCode: address.postal_code,
        country: address.country,
        phone: address.phone,
        isDefault: address.is_default,
      })),
      orders: orders.map((order) => ({
        id: num(order.id),
        code: order.code,
        state: order.state,
        totalCents: num(order.total_cents),
        placedAt: iso(order.placed_at),
      })),
      groups: groups.map((group) => ({ id: num(group.id), name: group.name })),
      customFields: await this.customFields.valuesFor('customer', id),
    };
  }

  async create(dto: CreateCustomerDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.db.queryOne('SELECT id FROM customer WHERE lower(email) = $1', [email]);
    if (existing) throw new ConflictException('A customer with this email already exists');

    const id = await this.db.transaction(async (query) => {
      const row = await query(
        'INSERT INTO customer (email, first_name, last_name, phone) VALUES ($1, $2, $3, $4) RETURNING id',
        [email, dto.firstName, dto.lastName, dto.phone ?? null],
      );
      const customerId = num(row[0]?.id);
      if (dto.street && dto.city) {
        await query(
          `INSERT INTO customer_address (customer_id, full_name, street, city, province, postal_code, country, phone, is_default)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)`,
          [
            customerId,
            `${dto.firstName} ${dto.lastName}`,
            dto.street,
            dto.city,
            dto.province ?? null,
            dto.postalCode ?? null,
            dto.country ?? 'United States',
            dto.phone ?? null,
          ],
        );
      }
      await this.customFields.saveValues(query, 'customer', customerId, dto.customFields);
      return customerId;
    });
    await this.cache.bump('dashboard');
    return this.getCustomer(id);
  }

  async update(id: number, dto: UpdateCustomerDto) {
    const existing = await this.db.queryOne('SELECT id FROM customer WHERE id = $1', [id]);
    if (!existing) throw new NotFoundException('Customer not found');
    const sets: string[] = [];
    const args: unknown[] = [];
    const assign = (column: string, value: unknown) => {
      args.push(value);
      sets.push(`${column} = $${args.length}`);
    };
    if (dto.firstName !== undefined) assign('first_name', dto.firstName);
    if (dto.lastName !== undefined) assign('last_name', dto.lastName);
    if (dto.phone !== undefined) assign('phone', dto.phone);
    if (sets.length > 0) {
      args.push(id);
      await this.db.query(`UPDATE customer SET ${sets.join(', ')} WHERE id = $${args.length}`, args);
    }
    if (dto.customFields !== undefined) {
      await this.db.transaction((query) =>
        this.customFields.saveValues(query, 'customer', id, dto.customFields),
      );
    }
    return this.getCustomer(id);
  }

  async delete(id: number) {
    await this.db.transaction(async (query) => {
      const rows = await query('DELETE FROM customer WHERE id = $1 RETURNING id', [id]);
      if (rows.length === 0) throw new NotFoundException('Customer not found');
      await query('DELETE FROM custom_field_value WHERE entity = $1 AND entity_id = $2', [
        'customer',
        id,
      ]);
    });
    await this.cache.bump('dashboard');
    return { ok: true };
  }
}
