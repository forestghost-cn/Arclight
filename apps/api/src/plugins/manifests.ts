/**
 * Build-time plugin manifests. Each manifest is the single source of truth for
 * a plugin's metadata, navigation entry, permissions and configuration schema,
 * so adding a plugin means adding a module plus an entry here.
 */
export interface PluginNavigationItem {
  label: string;
  href: string;
  icon: string;
  section?: string;
}

export interface PluginConfigField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'boolean' | 'select';
  required?: boolean;
  options?: string[];
  defaultValue?: string;
  hint?: string;
}

export interface PluginManifest {
  key: string;
  name: string;
  description: string;
  version: string;
  author: string;
  category: 'payment' | 'operations' | 'marketing' | 'analytics';
  builtin: boolean;
  /** Installed/enabled state applied only when the row is first created. */
  defaultInstalled: boolean;
  homepage: string | null;
  permissions: string[];
  tables: string[];
  routePrefix: string | null;
  navigation: PluginNavigationItem[];
  jobTypes: string[];
  dependencies: string[];
  hasPage: boolean;
  configSchema: PluginConfigField[];
}

export const PLUGIN_MANIFESTS: PluginManifest[] = [
  {
    key: 'cn-payments',
    name: 'Alipay / WeChat Pay',
    description:
      'QR payments through Alipay and WeChat Pay, with sandbox intents and provider credentials.',
    version: '1.2.0',
    author: 'Arclight',
    category: 'payment',
    builtin: true,
    defaultInstalled: true,
    homepage: 'https://opendocs.alipay.com/open',
    permissions: ['settings:read', 'settings:write', 'orders:read'],
    tables: ['payment_provider_config', 'cn_payment_intent'],
    routePrefix: '/cn-payments',
    navigation: [],
    jobTypes: [],
    dependencies: [],
    hasPage: false,
    configSchema: [],
  },
  {
    key: 'csv-export',
    name: 'Order CSV export',
    description:
      'Export orders as CSV in the background for finance reconciliation and offline analysis.',
    version: '1.1.0',
    author: 'Arclight',
    category: 'operations',
    builtin: false,
    defaultInstalled: false,
    homepage: null,
    permissions: ['orders:read'],
    tables: ['export_file'],
    routePrefix: '/plugins/csv-export',
    navigation: [],
    jobTypes: ['csv.export'],
    dependencies: [],
    hasPage: false,
    configSchema: [
      {
        key: 'includeCustomerEmail',
        label: 'Include customer email',
        type: 'boolean',
        defaultValue: 'true',
        hint: 'Uncheck when the export leaves the company.',
      },
    ],
  },
  {
    key: 'email-notifications',
    name: 'Transactional email',
    description:
      'Render order lifecycle emails into an outbox that can be reviewed, resent and delivered over SMTP.',
    version: '1.1.0',
    author: 'Arclight',
    category: 'operations',
    builtin: true,
    defaultInstalled: true,
    homepage: null,
    permissions: ['orders:read', 'orders:write'],
    tables: ['email_outbox'],
    routePrefix: '/notifications',
    navigation: [{ label: 'Notifications', href: '/notifications/', icon: 'mail', section: 'Sales' }],
    jobTypes: ['email.deliver'],
    dependencies: [],
    hasPage: true,
    configSchema: [
      {
        key: 'replyTo',
        label: 'Reply-to address',
        type: 'text',
        defaultValue: '',
        hint: 'Overrides the default reply-to header on outgoing mail.',
      },
    ],
  },
];
