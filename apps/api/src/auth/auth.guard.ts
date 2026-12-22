import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from './auth.service';
import { ApiKeysService, API_KEY_PREFIX } from '../api-keys/api-keys.service';
import { requiredPermission } from './permissions';
import { IS_PUBLIC_KEY, ROLES_KEY, AuthUser } from '../common/decorators';

export const SESSION_COOKIE = 'va_session';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly apiKeys: ApiKeysService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const header: string | undefined = request.headers?.authorization;
    const bearer = header?.startsWith('Bearer ') ? header.slice(7) : null;
    const token: string | null = request.cookies?.[SESSION_COOKIE] ?? bearer;

    // API keys are accepted via `x-api-key` or `Authorization: Bearer ak_…`.
    const apiKey =
      token?.startsWith(API_KEY_PREFIX) === true
        ? token
        : this.readApiKey(request);
    if (!token || token.startsWith(API_KEY_PREFIX)) {
      const user = apiKey ? await this.apiKeys.authenticate(apiKey) : null;
      if (!user) throw new UnauthorizedException('Not authenticated');
      request.user = user;
      return true;
    }

    const user = await this.auth.verifyToken(token);
    if (!user) throw new UnauthorizedException('Your session expired, please sign in again');
    request.user = user;
    return true;
  }

  private readApiKey(request: { headers?: Record<string, unknown> }): string | null {
    const headerValue = request.headers?.['x-api-key'];
    return typeof headerValue === 'string' && headerValue.trim() ? headerValue.trim() : null;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthUser | undefined;

    if (user?.role === 'superadmin') return true;

    // API keys are evaluated against permission points instead of role names, so
    // a key can be scoped to one domain regardless of its label. This also covers
    // read routes that carry no `@Roles` metadata.
    if (user?.kind === 'api-key') {
      const need = requiredPermission(request.method, request.path);
      if (need) {
        const granted = user.permissions ?? [];
        if (!granted.includes('*') && !granted.includes(need)) {
          throw new ForbiddenException(`API key is missing the ${need} permission`);
        }
        return true;
      }
    }

    // Public routes carry no roles and no user; the JWT guard already returned.
    if (!roles || roles.length === 0) return true;
    if (!user) throw new UnauthorizedException('Not authenticated');
    if (!roles.includes(user.role)) {
      throw new ForbiddenException('Your role does not allow this action');
    }
    return true;
  }
}
