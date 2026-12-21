import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { DbService } from '../db/db.service';
import { iso, num } from '../common/http';
import type { AuthUser } from '../common/decorators';

export const API_KEY_PREFIX = 'ak_';
export const API_KEY_ROLES = ['admin', 'viewer'] as const;

export class CreateApiKeyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @IsIn(API_KEY_ROLES as unknown as string[])
  role!: string;
}

function hashKey(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

@Injectable()
export class ApiKeysService {
  constructor(private readonly db: DbService) {}

  private map(row: Record<string, unknown>) {
    return {
      id: num(row.id),
      name: row.name,
      keyPrefix: row.key_prefix,
      role: row.role,
      enabled: Boolean(row.enabled),
      createdBy: row.created_by,
      lastUsedAt: iso(row.last_used_at),
      createdAt: iso(row.created_at),
      revokedAt: iso(row.revoked_at),
    };
  }

  async list() {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT id, name, key_prefix, role, enabled, created_by, last_used_at, created_at, revoked_at
       FROM api_key ORDER BY created_at DESC, id DESC`,
    );
    return { items: rows.map((row) => this.map(row)) };
  }

  async create(dto: CreateApiKeyDto, user: AuthUser) {
    const secret = `${API_KEY_PREFIX}${randomBytes(24).toString('hex')}`;
    const row = await this.db.queryOne<Record<string, unknown>>(
      `INSERT INTO api_key (name, key_prefix, key_hash, role, created_by)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [dto.name.trim(), secret.slice(0, 11), hashKey(secret), dto.role, user.email],
    );
    // The plaintext secret is returned exactly once, on creation.
    return { item: this.map(row!), secret };
  }

  async revoke(id: number) {
    const row = await this.db.queryOne<{ revoked_at: string | null }>(
      'SELECT revoked_at FROM api_key WHERE id = $1',
      [id],
    );
    if (!row) throw new NotFoundException('API key not found');
    if (row.revoked_at) throw new BadRequestException('This API key is already revoked');
    const updated = await this.db.queryOne<Record<string, unknown>>(
      `UPDATE api_key SET enabled = false, revoked_at = now() WHERE id = $1 RETURNING *`,
      [id],
    );
    return this.map(updated!);
  }

  /**
   * Resolves an `x-api-key` (or `Authorization: Bearer ak_…`) credential into a
   * request user. API keys can never hold the superadmin role.
   */
  async authenticate(secret: string): Promise<AuthUser | null> {
    if (!secret.startsWith(API_KEY_PREFIX)) return null;
    const row = await this.db.queryOne<Record<string, unknown>>(
      `SELECT id, name, role FROM api_key
       WHERE key_hash = $1 AND enabled = true AND revoked_at IS NULL`,
      [hashKey(secret)],
    );
    if (!row) return null;

    const id = num(row.id);
    // Throttle `last_used_at` writes so read-heavy integrations do not hammer the DB.
    await this.db.query(
      `UPDATE api_key SET last_used_at = now()
       WHERE id = $1 AND (last_used_at IS NULL OR last_used_at < now() - interval '60 seconds')`,
      [id],
    );

    const name = `API key · ${String(row.name)}`;
    return {
      id: 0,
      email: `api-key:${id}`,
      firstName: 'API key',
      lastName: String(row.name),
      name,
      role: String(row.role),
      status: 'active',
      lastLoginAt: null,
    };
  }
}
