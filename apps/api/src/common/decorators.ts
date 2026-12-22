import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'va:isPublic';
export const ROLES_KEY = 'va:roles';

/** Marks a route as reachable without a session (login, health, ...). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Restricts a route to the given roles. Superadmins always pass. */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user,
);

export interface AuthUser {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  name: string;
  role: string;
  status: string;
  lastLoginAt: string | null;
  /** Session users are gated by roles, API keys by permissions. */
  kind?: 'session' | 'api-key';
  permissions?: string[];
}
