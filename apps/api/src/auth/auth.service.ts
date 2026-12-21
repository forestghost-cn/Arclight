import { HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { DbService } from '../db/db.service';
import { CacheService } from '../infra/cache.service';
import { config } from '../config';
import { verifyPassword } from './password';
import { AuthUser } from '../common/decorators';

interface AdminRow {
  id: number;
  email: string;
  password_hash: string;
  first_name: string;
  last_name: string;
  role: string;
  status: string;
  last_login_at: string | Date | null;
}

export const SESSION_MAX_AGE_SECONDS = 12 * 60 * 60;

@Injectable()
export class AuthService {
  constructor(
    private readonly db: DbService,
    private readonly cache: CacheService,
  ) {}

  private toUser(row: AdminRow): AuthUser {
    return {
      id: Number(row.id),
      email: row.email,
      firstName: row.first_name,
      lastName: row.last_name,
      name: `${row.first_name} ${row.last_name}`,
      role: row.role,
      status: row.status,
      lastLoginAt: row.last_login_at ? new Date(row.last_login_at).toISOString() : null,
    };
  }

  async login(email: string, password: string, ip: string): Promise<AuthUser> {
    const normalizedEmail = email.trim().toLowerCase();
    const [ipAllowed, accountAllowed] = await Promise.all([
      this.cache.rateLimit(`login:ip:${ip}`, 12, 300),
      this.cache.rateLimit(`login:account:${normalizedEmail}`, 8, 300),
    ]);
    if (!ipAllowed || !accountAllowed) {
      throw new HttpException(
        'Too many sign-in attempts. Try again in a few minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const row = await this.db.queryOne<AdminRow>(
      'SELECT * FROM admin_user WHERE lower(email) = lower($1)',
      [normalizedEmail],
    );
    if (!row || !verifyPassword(password, row.password_hash)) {
      throw new UnauthorizedException('Incorrect email or password');
    }
    if (row.status !== 'active') {
      throw new UnauthorizedException('This account has been disabled');
    }
    await this.db.query('UPDATE admin_user SET last_login_at = now() WHERE id = $1', [row.id]);
    row.last_login_at = new Date().toISOString();
    return this.toUser(row);
  }

  signSession(user: AuthUser): string {
    return jwt.sign(
      { sub: String(user.id), email: user.email, role: user.role, name: user.name },
      config.jwtSecret,
      { expiresIn: SESSION_MAX_AGE_SECONDS },
    );
  }

  async verifyToken(token: string): Promise<AuthUser | null> {
    try {
      const payload = jwt.verify(token, config.jwtSecret, {
        algorithms: ['HS256'],
      }) as jwt.JwtPayload;
      const row = await this.db.queryOne<AdminRow>(
        'SELECT * FROM admin_user WHERE id = $1 AND status = $2',
        [Number(payload.sub), 'active'],
      );
      return row ? this.toUser(row) : null;
    } catch {
      return null;
    }
  }
}
