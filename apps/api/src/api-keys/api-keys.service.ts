import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import {
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { DbService } from '../db/db.service';
import { RedisService } from '../infra/redis.service';
import { ChannelsService } from '../channels/channels.service';
import { iso, num } from '../common/http';
import { PERMISSION_IDS, PERMISSIONS, ROLE_PERMISSIONS, permissionsForRole } from '../auth/permissions';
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

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissions?: string[];

  @IsOptional()
  @IsDateString()
  expiresAt?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  rateLimitPerMinute?: number;
}

function hashKey(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

@Injectable()
export class ApiKeysService {
  constructor(
    private readonly db: DbService,
    private readonly redis: RedisService,
    private readonly channels: ChannelsService,
  ) {}

  private map(row: Record<string, unknown>) {
    const stored = String(row.permissions ?? '')
      .split(',')
      .map((permission) => permission.trim())
      .filter(Boolean);
    return {
      id: num(row.id),
      name: row.name,
      keyPrefix: row.key_prefix,
      role: row.role,
      permissions: stored.length > 0 ? stored : permissionsForRole(String(row.role)),
      expiresAt: iso(row.expires_at),
      rateLimitPerMinute: row.rate_limit_per_minute ? num(row.rate_limit_per_minute) : null,
      enabled: Boolean(row.enabled),
      createdBy: row.created_by,
      lastUsedAt: iso(row.last_used_at),
      createdAt: iso(row.created_at),
      revokedAt: iso(row.revoked_at),
    };
  }

  /** Permission catalogue shared with the admin create-key form. */
  permissionCatalog() {
    return { items: PERMISSIONS, roleDefaults: ROLE_PERMISSIONS };
  }

  async list() {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT id, name, key_prefix, role, permissions, expires_at, rate_limit_per_minute,
              enabled, created_by, last_used_at, created_at, revoked_at
       FROM api_key ORDER BY created_at DESC, id DESC`,
    );
    return { items: rows.map((row) => this.map(row)) };
  }

  async create(dto: CreateApiKeyDto, user: AuthUser) {
    const requested = dto.permissions?.length
      ? [...new Set(dto.permissions)]
      : permissionsForRole(dto.role);
    const unknown = requested.filter((permission) => !PERMISSION_IDS.includes(permission));
    if (unknown.length > 0) {
      throw new BadRequestException(`Unknown permission: ${unknown.join(', ')}`);
    }
    const secret = `${API_KEY_PREFIX}${randomBytes(24).toString('hex')}`;
    const row = await this.db.queryOne<Record<string, unknown>>(
      `INSERT INTO api_key (name, key_prefix, key_hash, role, permissions, expires_at,
         rate_limit_per_minute, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [
        dto.name.trim(),
        secret.slice(0, 11),
        hashKey(secret),
        dto.role,
        requested.join(','),
        dto.expiresAt ?? null,
        dto.rateLimitPerMinute ?? null,
        user.email,
      ],
    );
    await this.audit(user.email, 'api_key.created', String(row?.id), requested.join(','));
    // The plaintext secret is returned exactly once, on creation.
    return { item: this.map(row!), secret };
  }

  async revoke(id: number, user: AuthUser) {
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
    await this.audit(user.email, 'api_key.revoked', String(id), null);
    return this.map(updated!);
  }

  private async audit(actor: string, action: string, entityId: string, detail: string | null) {
    await this.db.query(
      `INSERT INTO audit_log (actor, action, entity, entity_id, detail)
       VALUES ($1, $2, 'api_key', $3, $4)`,
      [actor, action, entityId, detail],
    );
  }

  /**
   * Resolves an `x-api-key` (or `Authorization: Bearer ak_…`) credential into a
   * request user. Expired or revoked keys behave like an unknown key, and an
   * optional per-key rate limit is enforced with the shared store.
   */
  async authenticate(secret: string): Promise<AuthUser | null> {
    if (!secret.startsWith(API_KEY_PREFIX)) return null;
    const row = await this.db.queryOne<Record<string, unknown>>(
      `SELECT id, name, role, permissions, expires_at, rate_limit_per_minute
       FROM api_key
       WHERE key_hash = $1 AND enabled = true AND revoked_at IS NULL
         AND (expires_at IS NULL OR expires_at > now())`,
      [hashKey(secret)],
    );
    if (!row) return null;

    const id = num(row.id);
    const limit = row.rate_limit_per_minute ? num(row.rate_limit_per_minute) : null;
    if (limit) {
      // Rate limits are per key and per channel, so one busy storefront cannot
      // exhaust the quota of another.
      const channel = await this.channels.active();
      const used = await this.redis.incr(`va:ratelimit:api-key:${id}:${channel.code}`, 60);
      if (used > limit) {
        throw new HttpException('API key rate limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
      }
    }

    // Throttle `last_used_at` writes so read-heavy integrations do not hammer the DB.
    await this.db.query(
      `UPDATE api_key SET last_used_at = now()
       WHERE id = $1 AND (last_used_at IS NULL OR last_used_at < now() - interval '60 seconds')`,
      [id],
    );

    const stored = String(row.permissions ?? '')
      .split(',')
      .map((permission) => permission.trim())
      .filter(Boolean);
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
      kind: 'api-key',
      permissions: stored.length > 0 ? stored : permissionsForRole(String(row.role)),
    };
  }
}
