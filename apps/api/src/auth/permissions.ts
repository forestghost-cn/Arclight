export interface PermissionDefinition {
  id: string;
  label: string;
  domain: string;
}

/**
 * Permission points shared by API keys and future role editing. Reads are
 * separated from writes so an integration can be scoped to a single domain.
 */
export const PERMISSIONS: PermissionDefinition[] = [
  { id: 'catalog:read', label: 'Read catalog', domain: 'catalog' },
  { id: 'catalog:write', label: 'Update catalog', domain: 'catalog' },
  { id: 'orders:read', label: 'Read orders', domain: 'orders' },
  { id: 'orders:write', label: 'Update orders', domain: 'orders' },
  { id: 'customers:read', label: 'Read customers', domain: 'customers' },
  { id: 'customers:write', label: 'Update customers', domain: 'customers' },
  { id: 'settings:read', label: 'Read settings', domain: 'settings' },
  { id: 'settings:write', label: 'Update settings', domain: 'settings' },
  { id: 'plugins:read', label: 'Read plugins', domain: 'plugins' },
  { id: 'plugins:write', label: 'Manage plugins', domain: 'plugins' },
];

export const PERMISSION_IDS = PERMISSIONS.map((permission) => permission.id);

export const ROLE_PERMISSIONS: Record<string, string[]> = {
  superadmin: ['*'],
  admin: [...PERMISSION_IDS],
  viewer: PERMISSION_IDS.filter((id) => id.endsWith(':read')),
};

export function permissionsForRole(role: string): string[] {
  return ROLE_PERMISSIONS[role] ?? ROLE_PERMISSIONS.viewer ?? [];
}

const DOMAIN_ROUTES: Array<[RegExp, string]> = [
  [/^\/api\/products/, 'catalog'],
  [/^\/api\/collections/, 'catalog'],
  [/^\/api\/facets/, 'catalog'],
  [/^\/api\/assets/, 'catalog'],
  [/^\/api\/orders/, 'orders'],
  [/^\/api\/notifications/, 'orders'],
  [/^\/api\/dashboard/, 'orders'],
  [/^\/api\/customers/, 'customers'],
  [/^\/api\/customer-groups/, 'customers'],
  [/^\/api\/plugins/, 'plugins'],
  [/^\/api\/api-keys/, 'settings'],
  [/^\/api\/users/, 'settings'],
  [/^\/api\/roles/, 'settings'],
  [/^\/api\/channels/, 'settings'],
  [/^\/api\/custom-fields/, 'settings'],
  [/^\/api\/global-settings/, 'settings'],
  [/^\/api\/system/, 'settings'],
  [/^\/api\/webhooks/, 'settings'],
  [/^\/api\/promotions/, 'settings'],
  [/^\/api\/shipping-methods/, 'settings'],
  [/^\/api\/payment-methods/, 'settings'],
  [/^\/api\/tax-/, 'settings'],
  [/^\/api\/cn-payments/, 'settings'],
];

/**
 * Resolves the permission an API key needs for a request, or `null` when the
 * path is outside the mapped domains (for example `/api/health`).
 */
export function requiredPermission(method: string, path: string): string | null {
  const clean = path.split('?')[0];
  for (const [pattern, domain] of DOMAIN_ROUTES) {
    if (pattern.test(clean)) {
      return `${domain}:${method === 'GET' || method === 'HEAD' ? 'read' : 'write'}`;
    }
  }
  return null;
}
