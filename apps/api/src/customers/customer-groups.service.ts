import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { iso, num } from '../common/http';
import {
  AddGroupMembersDto,
  CreateCustomerGroupDto,
  UpdateCustomerGroupDto,
} from './customer-groups.dto';

@Injectable()
export class CustomerGroupsService {
  constructor(private readonly db: DbService) {}

  async list() {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT g.id, g.name, g.description, g.created_at,
              COUNT(m.customer_id)::int AS member_count
       FROM customer_group g
       LEFT JOIN customer_group_member m ON m.group_id = g.id
       GROUP BY g.id
       ORDER BY g.name ASC`,
    );
    return {
      items: rows.map((row) => ({
        id: num(row.id),
        name: row.name,
        description: row.description ?? '',
        memberCount: num(row.member_count),
        createdAt: iso(row.created_at),
      })),
    };
  }

  async getGroup(id: number) {
    const row = await this.db.queryOne<Record<string, unknown>>(
      `SELECT g.id, g.name, g.description, g.created_at
       FROM customer_group g WHERE g.id = $1`,
      [id],
    );
    if (!row) throw new NotFoundException('Customer group not found');

    const members = await this.db.query<Record<string, unknown>>(
      `SELECT c.id, c.email, c.first_name, c.last_name, m.created_at AS joined_at
       FROM customer_group_member m
       JOIN customer c ON c.id = m.customer_id
       WHERE m.group_id = $1
       ORDER BY m.created_at DESC, c.id DESC`,
      [id],
    );

    return {
      id: num(row.id),
      name: row.name,
      description: row.description ?? '',
      createdAt: iso(row.created_at),
      memberCount: members.length,
      members: members.map((member) => ({
        id: num(member.id),
        email: member.email,
        firstName: member.first_name,
        lastName: member.last_name,
        name: `${member.first_name} ${member.last_name}`,
        joinedAt: iso(member.joined_at),
      })),
    };
  }

  async create(dto: CreateCustomerGroupDto) {
    const name = dto.name.trim();
    const duplicate = await this.db.queryOne(
      'SELECT id FROM customer_group WHERE lower(name) = lower($1)',
      [name],
    );
    if (duplicate) throw new ConflictException(`A group named "${name}" already exists`);
    const row = await this.db.queryOne<{ id: number }>(
      'INSERT INTO customer_group (name, description) VALUES ($1, $2) RETURNING id',
      [name, dto.description ?? ''],
    );
    return this.getGroup(num(row?.id));
  }

  async update(id: number, dto: UpdateCustomerGroupDto) {
    const existing = await this.db.queryOne('SELECT id FROM customer_group WHERE id = $1', [id]);
    if (!existing) throw new NotFoundException('Customer group not found');
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      const duplicate = await this.db.queryOne(
        'SELECT id FROM customer_group WHERE lower(name) = lower($1) AND id <> $2',
        [name, id],
      );
      if (duplicate) throw new ConflictException(`A group named "${name}" already exists`);
    }
    const sets: string[] = [];
    const args: unknown[] = [];
    const assign = (column: string, value: unknown) => {
      args.push(value);
      sets.push(`${column} = $${args.length}`);
    };
    if (dto.name !== undefined) assign('name', dto.name.trim());
    if (dto.description !== undefined) assign('description', dto.description);
    if (sets.length > 0) {
      args.push(id);
      await this.db.query(`UPDATE customer_group SET ${sets.join(', ')} WHERE id = $${args.length}`, args);
    }
    return this.getGroup(id);
  }

  async remove(id: number) {
    const rows = await this.db.query('DELETE FROM customer_group WHERE id = $1 RETURNING id', [id]);
    if (rows.length === 0) throw new NotFoundException('Customer group not found');
    return { ok: true };
  }

  async addMembers(id: number, dto: AddGroupMembersDto) {
    const group = await this.db.queryOne('SELECT id FROM customer_group WHERE id = $1', [id]);
    if (!group) throw new NotFoundException('Customer group not found');
    for (const customerId of Array.from(new Set(dto.customerIds))) {
      await this.db.query(
        `INSERT INTO customer_group_member (group_id, customer_id)
         SELECT $1, c.id FROM customer c WHERE c.id = $2
         ON CONFLICT DO NOTHING`,
        [id, customerId],
      );
    }
    return this.getGroup(id);
  }

  async removeMember(id: number, customerId: number) {
    const group = await this.db.queryOne('SELECT id FROM customer_group WHERE id = $1', [id]);
    if (!group) throw new NotFoundException('Customer group not found');
    await this.db.query('DELETE FROM customer_group_member WHERE group_id = $1 AND customer_id = $2', [
      id,
      customerId,
    ]);
    return this.getGroup(id);
  }
}
