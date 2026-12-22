'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/shell';
import { Icon } from '@/components/icons';
import {
  Avatar,
  Badge,
  Button,
  Card,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  SectionHeading,
  Select,
  Switch,
  Table,
  TableSkeleton,
  Tabs,
  Td,
  Textarea,
  Th,
} from '@/components/ui';
import { api, useApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/lib/toast';
import { formatDate, formatDateTime, relativeTime } from '@/lib/format';
import { useI18n, type Translate } from '@/lib/i18n';
import type {
  AdminUser,
  ApiKey,
  Channel,
  CustomFieldDef,
  CustomFieldEntity,
  CustomFieldType,
  GlobalSettingsResponse,
  RoleInfo,
  SystemStatus,
} from '@/lib/types';

const ROLE_TONE: Record<string, 'violet' | 'blue' | 'gray'> = {
  superadmin: 'violet',
  admin: 'blue',
  viewer: 'gray',
};

function roleLabel(t: Translate, role: string): string {
  if (role === 'superadmin') return t('Superadmin');
  if (role === 'admin') return t('Admin');
  if (role === 'viewer') return t('Viewer');
  return role;
}

function AdministratorsTab() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { t } = useI18n();
  const { data, loading, error, refetch } = useApi<{ items: AdminUser[]; roles: string[] }>('/users');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [deleting, setDeleting] = useState<AdminUser | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [role, setRole] = useState('admin');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState('active');
  const [editRole, setEditRole] = useState('admin');

  const canManage = user?.role === 'superadmin';

  function openInvite() {
    setEmail('');
    setFirstName('');
    setLastName('');
    setRole('admin');
    setPassword('');
    setFormError(null);
    setInviteOpen(true);
  }

  function openEdit(admin: AdminUser) {
    setEditing(admin);
    setEditRole(admin.role);
    setStatus(admin.status);
    setFormError(null);
  }

  async function invite() {
    setBusy(true);
    setFormError(null);
    try {
      await api('/users', {
        method: 'POST',
        body: JSON.stringify({ email, firstName, lastName, role, password }),
      });
      toast(t('Administrator invited'), 'success', email);
      setInviteOpen(false);
      refetch();
    } catch (cause) {
      setFormError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit() {
    if (!editing) return;
    setBusy(true);
    setFormError(null);
    try {
      await api(`/users/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: editRole, status }),
      });
      toast(t('Administrator updated'), 'success', editing.name);
      setEditing(null);
      refetch();
    } catch (cause) {
      setFormError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api(`/users/${deleting.id}`, { method: 'DELETE' });
      toast(t('Administrator removed'), 'success', deleting.name);
      setDeleting(null);
      refetch();
    } catch (cause) {
      toast(t('Could not remove administrator'), 'error', (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const items = data?.items ?? [];

  return (
    <Card>
      <SectionHeading
        title={t('Administrators')}
        description={t('People with access to this workspace.')}
        action={
          canManage ? (
            <Button size="sm" variant="primary" icon="plus" onClick={openInvite}>
              {t('Invite administrator')}
            </Button>
          ) : (
            <Badge tone="gray">{t('Read only')}</Badge>
          )
        }
      />
      {error ? <ErrorState message={error} onRetry={refetch} /> : null}
      {loading && !data ? (
        <TableSkeleton rows={4} columns={5} />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{t('Administrator')}</Th>
              <Th>{t('Role')}</Th>
              <Th>{t('Status')}</Th>
              <Th>{t('Last sign in')}</Th>
              <Th align="right">{t('Actions')}</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {items.map((admin) => (
              <tr key={admin.id} className="transition hover:bg-canvas/60">
                <Td>
                  <div className="flex items-center gap-2.5">
                    <Avatar name={admin.name} size={30} />
                    <div>
                      <p className="font-medium text-ink">
                        {admin.name}
                        {admin.id === user?.id ? <span className="ml-1.5 text-[10.5px] text-faint">{t('you')}</span> : null}
                      </p>
                      <p className="text-[11px] text-faint">{admin.email}</p>
                    </div>
                  </div>
                </Td>
                <Td>
                  <Badge tone={ROLE_TONE[admin.role] ?? 'gray'}>{roleLabel(t, admin.role)}</Badge>
                </Td>
                <Td>
                  <Badge tone={admin.status === 'active' ? 'green' : 'gray'} dot>
                    {admin.status === 'active' ? t('Active') : t('Disabled')}
                  </Badge>
                </Td>
                <Td>
                  <p className="text-[12px] text-ink-soft">{relativeTime(admin.lastLoginAt)}</p>
                  <p className="text-[10.5px] text-faint">{formatDateTime(admin.lastLoginAt)}</p>
                </Td>
                <Td align="right">
                  {canManage ? (
                    <div className="flex items-center justify-end gap-1">
                      <Button size="sm" variant="ghost" icon="edit" onClick={() => openEdit(admin)}>
                        <span className="sr-only">{t('Edit')}</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="trash"
                        className="text-rose-600 hover:bg-rose-50"
                        disabled={admin.id === user?.id}
                        onClick={() => setDeleting(admin)}
                      >
                        <span className="sr-only">{t('Delete')}</span>
                      </Button>
                    </div>
                  ) : (
                    <span className="text-[11.5px] text-faint">—</span>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={t('Invite administrator')}
        description={t('They can sign in immediately with the temporary password.')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setInviteOpen(false)}>
              {t('Cancel')}
            </Button>
            <Button variant="primary" loading={busy} onClick={invite}>
              {t('Create account')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {formError ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{formError}</div>
          ) : null}
          <Field label={t('Email')}>
            <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('First name')}>
              <Input value={firstName} onChange={(event) => setFirstName(event.target.value)} />
            </Field>
            <Field label={t('Last name')}>
              <Input value={lastName} onChange={(event) => setLastName(event.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Role')}>
              <Select value={role} onChange={(event) => setRole(event.target.value)}>
                <option value="admin">{t('Admin')}</option>
                <option value="viewer">{t('Viewer')}</option>
                <option value="superadmin">{t('Superadmin')}</option>
              </Select>
            </Field>
            <Field label={t('Temporary password')} hint={t('At least 8 characters')}>
              <Input
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={t('Edit administrator')}
        description={editing?.email}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              {t('Cancel')}
            </Button>
            <Button variant="primary" loading={busy} onClick={saveEdit}>
              {t('Save')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {formError ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{formError}</div>
          ) : null}
          <Field label={t('Role')}>
            <Select value={editRole} onChange={(event) => setEditRole(event.target.value)}>
              <option value="admin">{t('Admin')}</option>
              <option value="viewer">{t('Viewer')}</option>
              <option value="superadmin">{t('Superadmin')}</option>
            </Select>
          </Field>
          <Field label={t('Status')}>
            <Select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="active">{t('Active')}</option>
              <option value="disabled">{t('Disabled')}</option>
            </Select>
          </Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={t('Remove administrator')}
        description={t('They will lose access to this workspace immediately.')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              {t('Cancel')}
            </Button>
            <Button variant="danger" loading={busy} onClick={remove}>
              {t('Remove')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-soft">
          {t('Remove')} <span className="font-medium text-ink">{deleting?.name}</span>?
        </p>
      </Modal>
    </Card>
  );
}

function ChannelsTab() {
  const { toast } = useToast();
  const { t } = useI18n();
  const { data, loading, error, refetch } = useApi<{ items: Channel[] }>('/channels');
  const [editing, setEditing] = useState<Channel | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Channel | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [defaultLanguage, setDefaultLanguage] = useState('en');
  const [supportEmail, setSupportEmail] = useState('');
  const [taxIncluded, setTaxIncluded] = useState(false);
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  function fill(channel: Channel) {
    setCode(channel.code);
    setName(channel.name);
    setCurrency(channel.currency);
    setDefaultLanguage(channel.defaultLanguage);
    setSupportEmail(channel.supportEmail ?? '');
    setTaxIncluded(channel.taxIncluded);
    setDescription(channel.description ?? '');
  }

  function openCreate() {
    setEditing(null);
    setCode('');
    setName('');
    setCurrency('USD');
    setDefaultLanguage('en');
    setSupportEmail('');
    setTaxIncluded(false);
    setDescription('');
    setCreating(true);
  }

  function openEdit(channel: Channel) {
    fill(channel);
    setEditing(channel);
  }

  async function save() {
    setBusy(true);
    try {
      if (editing) {
        await api(`/channels/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name,
            currency,
            defaultLanguage,
            supportEmail,
            taxIncluded,
            description,
          }),
        });
        toast(t('Channel updated'), 'success', name);
        setEditing(null);
      } else {
        await api('/channels', {
          method: 'POST',
          body: JSON.stringify({
            code,
            name,
            currency,
            defaultLanguage,
            supportEmail,
            taxIncluded,
            description,
          }),
        });
        toast(t('Channel created'), 'success', name);
        setCreating(false);
      }
      refetch();
    } catch (cause) {
      toast(t('Could not save channel'), 'error', (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api(`/channels/${deleting.id}`, { method: 'DELETE' });
      toast(t('Channel deleted'), 'success', deleting.name);
      setDeleting(null);
      refetch();
    } catch (cause) {
      toast(t('Could not delete channel'), 'error', (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const items = data?.items ?? [];
  const modalOpen = creating || Boolean(editing);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[12.5px] text-muted">
          {t('Each channel keeps its own catalogue, orders, prices, tax rates and shipping methods.')}
        </p>
        <Button variant="primary" icon="plus" onClick={openCreate}>
          {t('New channel')}
        </Button>
      </div>

      {error ? (
        <Card>
          <ErrorState message={error} onRetry={refetch} />
        </Card>
      ) : null}
      {loading && !data ? (
        <Card className="p-5">
          <TableSkeleton rows={2} columns={4} />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {items.map((channel) => (
            <Card key={channel.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                    <Icon name="globe" size={18} />
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-[14px] font-semibold text-ink">{channel.name}</h3>
                      {channel.isDefault ? <Badge tone="green">{t('Default')}</Badge> : null}
                    </div>
                    <p className="font-mono text-[11px] text-faint">{channel.code}</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button size="sm" variant="secondary" icon="edit" onClick={() => openEdit(channel)}>
                    {t('Edit')}
                  </Button>
                  {!channel.isDefault ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="trash"
                      onClick={() => setDeleting(channel)}
                      aria-label={t('Delete channel')}
                    />
                  ) : null}
                </div>
              </div>
              <p className="mt-3 text-[12px] leading-5 text-muted">{channel.description || t('No description')}</p>
              <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-3 text-[12px]">
                <div>
                  <dt className="text-[10.5px] text-faint">{t('Currency')}</dt>
                  <dd className="mt-0.5 font-medium text-ink-soft">{channel.currency}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] text-faint">{t('Language')}</dt>
                  <dd className="mt-0.5 font-medium text-ink-soft">{channel.defaultLanguage.toUpperCase()}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] text-faint">{t('Support')}</dt>
                  <dd className="mt-0.5 truncate text-ink-soft">{channel.supportEmail ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] text-faint">{t('Tax')}</dt>
                  <dd className="mt-0.5 text-ink-soft">
                    {channel.taxIncluded ? t('Prices include tax') : t('Tax added at checkout')}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10.5px] text-faint">{t('Products')}</dt>
                  <dd className="mt-0.5 font-medium text-ink-soft">{channel.productCount}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] text-faint">{t('Orders')}</dt>
                  <dd className="mt-0.5 font-medium text-ink-soft">{channel.orderCount}</dd>
                </div>
              </dl>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        title={editing ? t('Edit channel') : t('New channel')}
        description={
          editing
            ? t('Channel {code}', { code: editing.code })
            : t('A channel has its own catalogue, orders and pricing configuration.')
        }
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setCreating(false);
                setEditing(null);
              }}
            >
              {t('Cancel')}
            </Button>
            <Button variant="primary" loading={busy} onClick={save}>
              {editing ? t('Save changes') : t('Create channel')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {!editing ? (
            <Field label={t('Code')} hint={t('Used in API requests and cannot be changed later.')}>
              <Input value={code} onChange={(event) => setCode(event.target.value)} placeholder="eu-store" />
            </Field>
          ) : null}
          <Field label={t('Name')}>
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Currency')}>
              <Select value={currency} onChange={(event) => setCurrency(event.target.value)}>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </Select>
            </Field>
            <Field label={t('Language')}>
              <Select value={defaultLanguage} onChange={(event) => setDefaultLanguage(event.target.value)}>
                <option value="en">English</option>
                <option value="zh">中文</option>
                <option value="de">Deutsch</option>
                <option value="fr">Français</option>
              </Select>
            </Field>
          </div>
          <Field label={t('Support email')}>
            <Input value={supportEmail} onChange={(event) => setSupportEmail(event.target.value)} />
          </Field>
          <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2.5">
            <div>
              <p className="text-[12.5px] font-medium text-ink-soft">{t('Tax inclusive pricing')}</p>
              <p className="text-[10.5px] text-muted">{t('Display prices with tax already included')}</p>
            </div>
            <Switch checked={taxIncluded} onChange={setTaxIncluded} />
          </div>
          <Field label={t('Description')}>
            <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={t('Delete channel')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              {t('Cancel')}
            </Button>
            <Button variant="danger" loading={busy} onClick={remove}>
              {t('Delete')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-soft">
          {t('Remove')} <span className="font-medium text-ink">{deleting?.name}</span>?
        </p>
        <p className="mt-2 text-[12px] text-muted">
          {t('A channel can only be deleted when it no longer owns products, orders, tax rates or shipping methods.')}
        </p>
      </Modal>
    </div>
  );
}

function RolesTab() {
  const { t } = useI18n();
  const { data, loading, error, refetch } = useApi<{ items: RoleInfo[] }>('/roles');

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {error ? (
        <Card className="lg:col-span-3">
          <ErrorState message={error} onRetry={refetch} />
        </Card>
      ) : null}
      {loading && !data
        ? [0, 1, 2].map((item) => (
            <Card key={item} className="space-y-3 p-5">
              <div className="skeleton h-4 w-24" />
              <div className="skeleton h-3 w-full" />
              <div className="skeleton h-3 w-2/3" />
            </Card>
          ))
        : data?.items.map((role) => (
            <Card key={role.id} className="flex flex-col p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-[14px] font-semibold text-ink">{t(role.name)}</h3>
                <Badge tone={ROLE_TONE[role.id] ?? 'gray'}>{roleLabel(t, role.id)}</Badge>
              </div>
              <p className="mt-2 flex-1 text-[12px] leading-5 text-muted">{t(role.description)}</p>
              <div className="mt-4 space-y-1.5 border-t border-line pt-3">
                {role.permissions.map((permission) => (
                  <div key={permission} className="flex items-center gap-1.5 text-[11.5px] text-ink-soft">
                    <Icon name="check" size={12} className="text-brand-600" />
                    {t(permission)}
                  </div>
                ))}
              </div>
            </Card>
          ))}
    </div>
  );
}

function ApiKeysTab() {
  const { t } = useI18n();
  const { toast } = useToast();
  const { data, loading, error, refetch } = useApi<{ items: ApiKey[] }>('/api-keys');
  const { data: catalog } = useApi<{
    items: Array<{ id: string; label: string; domain: string }>;
    roleDefaults: Record<string, string[]>;
  }>('/api-keys/permissions');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [role, setRole] = useState<'viewer' | 'admin'>('viewer');
  const [permissions, setPermissions] = useState<string[]>([]);
  const [expiresAt, setExpiresAt] = useState('');
  const [rateLimit, setRateLimit] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<ApiKey | null>(null);

  function openCreate() {
    setName('');
    setRole('viewer');
    setPermissions(catalog?.roleDefaults.viewer ?? []);
    setExpiresAt('');
    setRateLimit('');
    setFormError(null);
    setCreating(true);
  }

  function changeRole(next: 'viewer' | 'admin') {
    setRole(next);
    setPermissions(catalog?.roleDefaults[next] ?? []);
  }

  async function create() {
    setBusy(true);
    setFormError(null);
    try {
      const result = await api<{ item: ApiKey; secret: string }>('/api-keys', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          role,
          permissions,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : undefined,
          rateLimitPerMinute: rateLimit ? Number(rateLimit) : undefined,
        }),
      });
      setCreating(false);
      setSecret(result.secret);
      toast(t('API key created'), 'success', result.item.name);
      refetch();
    } catch (cause) {
      setFormError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    if (!revoking) return;
    setBusy(true);
    try {
      await api(`/api-keys/${revoking.id}`, { method: 'DELETE' });
      toast(t('API key revoked'), 'success', revoking.name);
      setRevoking(null);
      refetch();
    } catch (cause) {
      toast(t('Could not revoke the API key'), 'error', (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copySecret() {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      toast(t('Copied to clipboard'), 'success');
    } catch {
      toast(t('Copy failed'), 'error');
    }
  }

  const items = data?.items ?? [];

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-ink">{t('API keys')}</p>
          <p className="mt-0.5 text-[11.5px] text-muted">
            {t('Programmatic access without sharing an administrator session.')}{' '}
            {t('Send it as x-api-key or Authorization: Bearer <key>.')}
          </p>
        </div>
        <Button variant="primary" icon="plus" onClick={openCreate}>
          {t('Create API key')}
        </Button>
      </Card>

      {error ? (
        <Card>
          <ErrorState message={error} onRetry={refetch} />
        </Card>
      ) : null}

      <Card>
        {loading && !data ? (
          <TableSkeleton rows={4} columns={5} />
        ) : items.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-[13px] font-medium text-ink">{t('No API keys yet')}</p>
            <p className="mt-1 text-[12px] text-muted">
              {t('Create a key for scripts, integrations or reporting jobs.')}
            </p>
          </div>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{t('Key name')}</Th>
                <Th>{t('Key role')}</Th>
                <Th>{t('Last used')}</Th>
                <Th>{t('Created by')}</Th>
                <Th>{t('Status')}</Th>
                <Th className="w-24" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((key) => {
                const revoked = Boolean(key.revokedAt);
                return (
                  <tr key={key.id}>
                    <Td>
                      <p className="text-[12.5px] font-medium text-ink">{key.name}</p>
                      <p className="font-mono text-[10.5px] text-faint">{key.keyPrefix}••••</p>
                    </Td>
                    <Td>
                      <Badge tone={key.role === 'admin' ? 'blue' : 'gray'}>
                        {key.role === 'admin' ? t('Read and write') : t('Read only')}
                      </Badge>
                      <p className="mt-1 text-[10.5px] text-faint">
                        {t('{count} permissions', { count: key.permissions.length })}
                      </p>
                    </Td>
                    <Td className="text-[11.5px] text-muted">
                      {key.lastUsedAt ? formatDateTime(key.lastUsedAt) : t('Never used')}
                    </Td>
                    <Td className="text-[11.5px] text-muted">{key.createdBy ?? '—'}</Td>
                    <Td>
                      <Badge tone={revoked ? 'red' : 'green'} dot>
                        {revoked ? t('Revoked') : t('Active')}
                      </Badge>
                      {key.expiresAt ? (
                        <p className="mt-1 text-[10.5px] text-faint">
                          {t('Expires {date}', { date: formatDate(key.expiresAt) })}
                        </p>
                      ) : null}
                    </Td>
                    <Td>
                      {revoked ? null : (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-rose-600 hover:bg-rose-50"
                          onClick={() => setRevoking(key)}
                        >
                          {t('Revoke')}
                        </Button>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        title={t('Create API key')}
        description={t('The secret is shown once. Store it in your secret manager.')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreating(false)}>
              {t('Cancel')}
            </Button>
            <Button variant="primary" loading={busy} disabled={!name.trim()} onClick={create}>
              {t('Create API key')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label={t('Key name')} htmlFor="api-key-name">
            <Input
              id="api-key-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Reporting job"
            />
          </Field>
          <Field label={t('Key role')} htmlFor="api-key-role">
            <Select
              id="api-key-role"
              value={role}
              onChange={(event) => changeRole(event.target.value as 'viewer' | 'admin')}
            >
              <option value="viewer">{t('Read only')}</option>
              <option value="admin">{t('Read and write')}</option>
            </Select>
          </Field>
          <div>
            <p className="mb-1.5 text-[12px] font-medium text-ink-soft">{t('Permissions')}</p>
            <div className="grid max-h-40 gap-1.5 overflow-y-auto rounded-lg border border-line p-2.5">
              {(catalog?.items ?? []).map((permission) => {
                const checked = permissions.includes(permission.id);
                return (
                  <label
                    key={permission.id}
                    className="flex cursor-pointer items-center gap-2 text-[11.5px] text-ink-soft"
                  >
                    <input
                      type="checkbox"
                      className="size-3.5 accent-brand-600"
                      checked={checked}
                      onChange={(event) =>
                        setPermissions((current) =>
                          event.target.checked
                            ? [...new Set([...current, permission.id])]
                            : current.filter((id) => id !== permission.id),
                        )
                      }
                    />
                    <span className="font-mono text-[10.5px] text-muted">{permission.id}</span>
                    {t(permission.label)}
                  </label>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Expires at')} hint={t('Leave empty for no expiry')}>
              <Input
                type="date"
                value={expiresAt}
                onChange={(event) => setExpiresAt(event.target.value)}
              />
            </Field>
            <Field label={t('Rate limit / minute')} hint={t('Optional requests per minute')}>
              <Input
                type="number"
                min="1"
                value={rateLimit}
                onChange={(event) => setRateLimit(event.target.value)}
              />
            </Field>
          </div>
          {formError ? <p className="text-[12px] text-rose-600">{formError}</p> : null}
        </div>
      </Modal>

      <Modal
        open={Boolean(secret)}
        onClose={() => setSecret(null)}
        title={t('API key created')}
        description={t('The secret is shown once. Store it in your secret manager.')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSecret(null)}>
              {t('Close')}
            </Button>
            <Button variant="primary" icon="copy" onClick={copySecret}>
              {t('Copy key')}
            </Button>
          </>
        }
      >
        <code className="block break-all rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-[12px] text-ink">
          {secret}
        </code>
      </Modal>

      <Modal
        open={Boolean(revoking)}
        onClose={() => setRevoking(null)}
        title={t('Revoke {name}', { name: revoking?.name ?? '' })}
        description={t('Revoked keys stop working immediately.')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRevoking(null)}>
              {t('Cancel')}
            </Button>
            <Button variant="danger" loading={busy} onClick={revoke}>
              {t('Revoke')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-soft">{revoking?.keyPrefix}••••</p>
      </Modal>
    </div>
  );
}

function SystemTab() {
  const { t } = useI18n();
  const { toast } = useToast();
  const { data, loading, error, refetch } = useApi<SystemStatus>('/system/status');
  const [retrying, setRetrying] = useState<string | null>(null);

  async function retryJob(id: string) {
    setRetrying(id);
    try {
      await api(`/system/jobs/${id}/retry`, { method: 'POST' });
      toast(t('Job re-queued'), 'success', id.slice(0, 8));
      refetch();
    } catch (cause) {
      toast(t('Could not retry the job'), 'error', (cause as Error).message);
    } finally {
      setRetrying(null);
    }
  }

  if (loading && !data) {
    return (
      <Card className="p-5">
        <TableSkeleton rows={3} columns={3} />
      </Card>
    );
  }

  if (error || !data) {
    return (
      <Card>
        <ErrorState message={error ?? t('Unable to read system status')} onRetry={refetch} />
      </Card>
    );
  }

  const cards = [
    {
      title: t('Database'),
      icon: 'database' as const,
      status: data.database.connected ? t('Connected') : t('Unavailable'),
      tone: data.database.connected ? ('green' as const) : ('red' as const),
      rows: [
        [t('Driver'), data.database.driver === 'postgres' ? t('PostgreSQL (external)') : t('PGlite (embedded)')],
        [t('Mode'), data.database.driver === 'postgres' ? 'DATABASE_URL' : t('Ephemeral demo store')],
      ],
    },
    {
      title: t('Redis'),
      icon: 'server' as const,
      status: data.redis.connected ? t('Connected') : t('In-process fallback'),
      tone: data.redis.connected ? ('green' as const) : ('amber' as const),
      rows: [
        [t('Mode'), data.redis.mode === 'redis' ? 'Redis' : t('Memory store')],
        [t('Last error'), data.redis.lastError ?? t('None')],
      ],
    },
    {
      title: t('Job queue'),
      icon: 'activity' as const,
      status: t('{count} pending', { count: data.queue.pending }),
      tone: data.queue.pending > 0 ? ('amber' as const) : ('green' as const),
      rows: [
        [t('Processed'), String(data.queue.processed)],
        [t('Failed'), String(data.queue.failed)],
        [t('Running'), String(data.queue.running)],
      ],
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        {cards.map((card) => (
          <Card key={card.title} className="p-5">
            <div className="flex items-start justify-between">
              <span className="flex size-9 items-center justify-center rounded-lg bg-canvas text-muted">
                <Icon name={card.icon} size={16} />
              </span>
              <Badge tone={card.tone} dot>
                {card.status}
              </Badge>
            </div>
            <h3 className="mt-3 text-[13.5px] font-semibold text-ink">{card.title}</h3>
            <dl className="mt-3 space-y-1.5">
              {card.rows.map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-3 text-[11.5px]">
                  <dt className="text-muted">{label}</dt>
                  <dd className="truncate text-right font-medium text-ink-soft">{value}</dd>
                </div>
              ))}
            </dl>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionHeading title={t('Workspace data')} description={t('Row counts in the active database')} />
          <div className="grid grid-cols-2 gap-3 px-5 pb-5">
            {[
              [t('Products'), data.counts.products],
              [t('Orders'), data.counts.orders],
              [t('Customers'), data.counts.customers],
              [t('Administrators'), data.counts.administrators],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-lg border border-line bg-elevated px-3 py-2.5">
                <p className="text-[10.5px] text-muted">{label}</p>
                <p className="mt-0.5 text-[18px] font-semibold tabular-nums text-ink">{value}</p>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <SectionHeading title={t('Runtime')} description={t('Node process serving the API and admin bundle')} />
          <dl className="space-y-2 px-5 pb-5 text-[12px]">
            {[
              ['Node.js', data.runtime.node],
              [t('Environment'), data.runtime.env],
              [
                t('Uptime'),
                t('{minutes}m {seconds}s', {
                  minutes: Math.floor(data.runtime.uptimeSeconds / 60),
                  seconds: data.runtime.uptimeSeconds % 60,
                }),
              ],
              [t('Memory (RSS)'), `${data.runtime.memoryMb} MB`],
            ].map(([label, value]) => (
              <div key={String(label)} className="flex items-center justify-between border-b border-line pb-2 last:border-0">
                <dt className="text-muted">{label}</dt>
                <dd className="font-medium text-ink-soft">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      <Card>
        <SectionHeading
          title={t('Deployment notes')}
          description={t('How this build behaves on a single-node cloud runtime')}
        />
        <div className="space-y-2.5 px-5 pb-5 text-[12px] leading-5 text-ink-soft">
          <p className="flex gap-2">
            <Icon name="info" size={14} className="mt-0.5 shrink-0 text-brand-600" />
            {t('The admin bundle is a static export served by the API process, so one Node 20 service powers the whole workspace.')}
          </p>
          <p className="flex gap-2">
            <Icon name="database" size={14} className="mt-0.5 shrink-0 text-brand-600" />
            {t('Set')} <code className="rounded bg-canvas px-1 font-mono text-[11px]">DATABASE_URL</code>{' '}
            {t('for durable PostgreSQL. Without it the app runs an embedded PGlite store that resets when the instance restarts.')}
          </p>
          <p className="flex gap-2">
            <Icon name="server" size={14} className="mt-0.5 shrink-0 text-brand-600" />
            {t('Set')} <code className="rounded bg-canvas px-1 font-mono text-[11px]">REDIS_URL</code>{' '}
            {t('to enable shared caching, rate limiting and the job queue across instances.')}
          </p>
        </div>
      </Card>

      <Card>
        <SectionHeading
          title={t('Schema migrations')}
          description={t('Applied versions recorded in the schema_migration table')}
        />
        <div className="divide-y divide-line px-5 pb-3">
          {data.migrations.length === 0 ? (
            <p className="py-6 text-center text-[12px] text-muted">{t('No migrations recorded')}</p>
          ) : (
            data.migrations.map((migration) => (
              <div key={migration.version} className="flex items-center gap-3 py-2.5 text-[11.5px]">
                <Badge tone="blue">{migration.version}</Badge>
                <span className="font-mono text-[11px] text-ink-soft">{migration.name}</span>
                <span className="ml-auto text-faint">{formatDateTime(migration.appliedAt)}</span>
              </div>
            ))
          )}
        </div>
      </Card>

      <Card>
        <SectionHeading
          title={t('Failed jobs')}
          description={t('Background work that exhausted its retries')}
        />
        <div className="divide-y divide-line px-5 pb-3">
          {data.queue.failedJobs.length === 0 ? (
            <p className="py-6 text-center text-[12px] text-muted">{t('No failed jobs')}</p>
          ) : (
            data.queue.failedJobs.map((job) => (
              <div key={job.id} className="flex items-center gap-3 py-2.5 text-[11.5px]">
                <Badge tone="red">{t('Failed')}</Badge>
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-[11px] text-ink-soft">{job.type}</p>
                  <p className="truncate text-[10.5px] text-faint">
                    {job.lastError ?? '—'} · {job.attempts}/{job.maxAttempts}
                  </p>
                </div>
                <span className="text-faint">{formatDate(job.finishedAt)}</span>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={retrying === job.id}
                  onClick={() => retryJob(job.id)}
                >
                  {t('Retry')}
                </Button>
              </div>
            ))
          )}
        </div>
      </Card>

      <Card>
        <SectionHeading title={t('Recent jobs')} description={t('Queue activity processed by this instance')} />
        <div className="divide-y divide-line px-5 pb-3">
          {data.queue.recent.length === 0 ? (
            <p className="py-6 text-center text-[12px] text-muted">{t('No jobs processed yet')}</p>
          ) : (
            data.queue.recent.map((job) => (
              <div key={job.id} className="flex items-center gap-3 py-2.5 text-[11.5px]">
                <Badge tone={job.status === 'done' ? 'green' : 'red'}>{job.status}</Badge>
                <span className="font-mono text-[11px] text-ink-soft">{job.type}</span>
                <span className="ml-auto text-faint">{formatDate(job.finishedAt)}</span>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}

function GlobalSettingsForm({ initial, keyCount }: { initial: Record<string, string>; keyCount: number }) {
  const { toast } = useToast();
  const { t } = useI18n();
  const [storeName, setStoreName] = useState(initial.storeName ?? '');
  const [storeDescription, setStoreDescription] = useState(initial.storeDescription ?? '');
  const [supportEmail, setSupportEmail] = useState(initial.supportEmail ?? '');
  const [supportPhone, setSupportPhone] = useState(initial.supportPhone ?? '');
  const [defaultCurrency, setDefaultCurrency] = useState(initial.defaultCurrency ?? 'USD');
  const [defaultLanguage, setDefaultLanguage] = useState(initial.defaultLanguage ?? 'en');
  const [orderCodePrefix, setOrderCodePrefix] = useState(initial.orderCodePrefix ?? 'ARC');
  const [trackInventory, setTrackInventory] = useState(initial.trackInventory !== 'false');
  const [allowBackorder, setAllowBackorder] = useState(initial.allowBackorder === 'true');
  const [outOfStockThreshold, setOutOfStockThreshold] = useState(initial.outOfStockThreshold ?? '0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api('/global-settings', {
        method: 'PATCH',
        body: JSON.stringify({
          storeName,
          storeDescription,
          supportEmail,
          supportPhone,
          defaultCurrency,
          defaultLanguage,
          orderCodePrefix,
          trackInventory: String(trackInventory),
          outOfStockThreshold,
          allowBackorder: String(allowBackorder),
        }),
      });
      toast(t('Global settings saved'), 'success', storeName);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <Card>
          <SectionHeading
            title={t('Storefront identity')}
            description={t('Shown on order emails and invoices.')}
          />
          <div className="space-y-4 px-5 pb-5">
            {error ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">
                {error}
              </div>
            ) : null}
            <Field label={t('Store name')}>
              <Input value={storeName} onChange={(event) => setStoreName(event.target.value)} />
            </Field>
            <Field label={t('Store description')}>
              <Textarea value={storeDescription} onChange={(event) => setStoreDescription(event.target.value)} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Support email')}>
                <Input
                  type="email"
                  value={supportEmail}
                  onChange={(event) => setSupportEmail(event.target.value)}
                />
              </Field>
              <Field label={t('Support phone')}>
                <Input value={supportPhone} onChange={(event) => setSupportPhone(event.target.value)} />
              </Field>
            </div>
          </div>
        </Card>

        <Card>
          <SectionHeading title={t('Localisation')} description={t('Defaults applied to new channels and orders.')} />
          <div className="grid gap-4 px-5 pb-5 sm:grid-cols-3">
            <Field label={t('Default currency')}>
              <Select value={defaultCurrency} onChange={(event) => setDefaultCurrency(event.target.value)}>
                <option value="USD">{t('USD — US Dollar')}</option>
                <option value="EUR">{t('EUR — Euro')}</option>
                <option value="GBP">{t('GBP — British Pound')}</option>
              </Select>
            </Field>
            <Field label={t('Default language')}>
              <Select value={defaultLanguage} onChange={(event) => setDefaultLanguage(event.target.value)}>
                <option value="en">{t('English')}</option>
                <option value="de">{t('German')}</option>
                <option value="fr">{t('French')}</option>
              </Select>
            </Field>
            <Field label={t('Order code prefix')} hint={t('e.g. ARC-10421')}>
              <Input
                value={orderCodePrefix}
                onChange={(event) => setOrderCodePrefix(event.target.value.toUpperCase())}
                className="font-mono"
              />
            </Field>
          </div>
        </Card>

        <Card>
          <SectionHeading title={t('Inventory')} description={t('How stock levels behave across the catalog.')} />
          <div className="space-y-2 px-5 pb-5">
            <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2">
              <div>
                <p className="text-[12px] font-medium text-ink-soft">{t('Track inventory')}</p>
                <p className="text-[10.5px] text-muted">{t('Decrement stock when orders are placed')}</p>
              </div>
              <Switch checked={trackInventory} onChange={setTrackInventory} />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2">
              <div>
                <p className="text-[12px] font-medium text-ink-soft">{t('Allow backorder')}</p>
                <p className="text-[10.5px] text-muted">{t('Sell variants after stock reaches zero')}</p>
              </div>
              <Switch checked={allowBackorder} onChange={setAllowBackorder} />
            </div>
            <Field
              label={t('Out of stock threshold')}
              hint={t('Variants at or below this level are flagged as low stock.')}
            >
              <Input
                type="number"
                min="0"
                value={outOfStockThreshold}
                onChange={(event) => setOutOfStockThreshold(event.target.value)}
              />
            </Field>
          </div>
        </Card>
      </div>

      <div className="space-y-4">
        <Card>
          <SectionHeading title={t('Save changes')} description={t('Applies to this instance immediately.')} />
          <div className="space-y-3 px-5 pb-5">
            <p className="text-[12px] leading-5 text-muted">
              {t('Global settings are stored in the database and are safe to edit while the storefront is live.')}
            </p>
            <Button variant="primary" loading={busy} onClick={save} className="w-full">
              {t('Save global settings')}
            </Button>
          </div>
        </Card>
        <Card>
          <SectionHeading title={t('Storage')} description={t('Values live in the global_setting table.')} />
          <div className="space-y-2 px-5 pb-5 text-[11.5px] text-muted">
            <p className="flex justify-between gap-2">
              <span>{t('Keys stored')}</span>
              <span className="font-mono text-ink-soft">{keyCount}</span>
            </p>
            <p className="flex justify-between gap-2">
              <span>{t('Seeded on first boot')}</span>
              <span className="font-mono text-ink-soft">{t('yes')}</span>
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}

function GlobalSettingsTab() {
  const { t } = useI18n();
  const { data, loading, error, refetch } = useApi<GlobalSettingsResponse>('/global-settings');

  if (loading && !data) {
    return (
      <Card>
        <TableSkeleton rows={6} columns={2} />
      </Card>
    );
  }
  if (error || !data) {
    return (
      <Card>
        <ErrorState message={error ?? t('Could not load global settings')} onRetry={refetch} />
      </Card>
    );
  }
  return <GlobalSettingsForm initial={data.settings} keyCount={data.items.length} />;
}

const CUSTOM_FIELD_TYPES: Array<{ value: CustomFieldType; label: string }> = [
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'boolean', label: 'Boolean' },
  { value: 'select', label: 'Select' },
];

function CustomFieldsTab() {
  const { toast } = useToast();
  const { t } = useI18n();
  const [entity, setEntity] = useState<CustomFieldEntity>('product');
  const { data, loading, error, refetch } = useApi<{ items: CustomFieldDef[] }>(
    `/custom-fields?entity=${entity}`,
  );
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<CustomFieldDef | null>(null);
  const [deleting, setDeleting] = useState<CustomFieldDef | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    key: '',
    label: '',
    type: 'text' as CustomFieldType,
    required: false,
    isPublic: false,
    options: '',
  });

  function openCreate() {
    setEditing(null);
    setForm({ key: '', label: '', type: 'text', required: false, isPublic: false, options: '' });
    setCreating(true);
  }

  function openEdit(definition: CustomFieldDef) {
    setEditing(definition);
    setForm({
      key: definition.key,
      label: definition.label,
      type: definition.type,
      required: definition.required,
      isPublic: definition.public,
      options: definition.options.join('\n'),
    });
  }

  async function save() {
    setBusy(true);
    const options = form.options
      .split(/[\n,]/)
      .map((option) => option.trim())
      .filter(Boolean);
    try {
      if (editing) {
        await api(`/custom-fields/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            label: form.label,
            type: form.type,
            required: form.required,
            isPublic: form.isPublic,
            options,
          }),
        });
        toast(t('Field updated'), 'success', form.label);
        setEditing(null);
      } else {
        await api('/custom-fields', {
          method: 'POST',
          body: JSON.stringify({
            entity,
            key: form.key,
            label: form.label,
            type: form.type,
            required: form.required,
            isPublic: form.isPublic,
            options,
          }),
        });
        toast(t('Field created'), 'success', form.label);
        setCreating(false);
      }
      refetch();
    } catch (cause) {
      toast(t('Could not save field'), 'error', (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api(`/custom-fields/${deleting.id}`, { method: 'DELETE' });
      toast(t('Field deleted'), 'success', deleting.label);
      setDeleting(null);
      refetch();
    } catch (cause) {
      toast(t('Could not delete field'), 'error', (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const items = data?.items ?? [];
  const modalOpen = creating || Boolean(editing);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-1.5">
          {(['product', 'customer'] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setEntity(value)}
              className={`rounded-lg border px-3 py-1.5 text-[12px] transition ${
                entity === value
                  ? 'border-brand-300 bg-brand-50 font-medium text-brand-800'
                  : 'border-line bg-white text-ink-soft hover:border-line-strong'
              }`}
            >
              {value === 'product' ? t('Product fields') : t('Customer fields')}
            </button>
          ))}
        </div>
        <Button variant="primary" icon="plus" onClick={openCreate}>
          {t('New field')}
        </Button>
      </div>

      <p className="rounded-lg border border-line bg-canvas/50 px-3 py-2 text-[11.5px] leading-5 text-muted">
        {t(
          'Custom fields store extra product or customer metadata. Use facets instead when the value should be filterable in the catalogue.',
        )}
      </p>

      {error ? (
        <Card>
          <ErrorState message={error} onRetry={refetch} />
        </Card>
      ) : null}
      {loading && !data ? (
        <Card className="p-5">
          <TableSkeleton rows={3} columns={3} />
        </Card>
      ) : (
        <Card className="divide-y divide-line">
          {items.length === 0 ? (
            <p className="p-5 text-[12.5px] text-muted">{t('No custom fields yet.')}</p>
          ) : (
            items.map((definition) => (
              <div
                key={definition.id}
                className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-medium text-ink">
                    {definition.label}
                    <Badge tone="gray">
                      {t(
                        CUSTOM_FIELD_TYPES.find((type) => type.value === definition.type)?.label ??
                          'Text',
                      )}
                    </Badge>
                    {definition.required ? <Badge tone="blue">{t('Required')}</Badge> : null}
                    <Badge tone={definition.public ? 'green' : 'gray'}>
                      {definition.public ? t('Public') : t('Internal')}
                    </Badge>
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-faint">
                    {definition.key}
                    {definition.type === 'select' && definition.options.length > 0
                      ? ` · ${definition.options.join(', ')}`
                      : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button size="sm" variant="secondary" icon="edit" onClick={() => openEdit(definition)}>
                    {t('Edit')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="trash"
                    aria-label={t('Delete field')}
                    onClick={() => setDeleting(definition)}
                  />
                </div>
              </div>
            ))
          )}
        </Card>
      )}

      <Modal
        open={modalOpen}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        title={editing ? t('Edit field') : t('New field')}
        description={t('Fields appear on the {entity} edit screen.', {
          entity: entity === 'product' ? t('product') : t('customer'),
        })}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setCreating(false);
                setEditing(null);
              }}
            >
              {t('Cancel')}
            </Button>
            <Button variant="primary" loading={busy} onClick={save}>
              {editing ? t('Save changes') : t('Create field')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {!editing ? (
            <Field label={t('Field key')} hint={t('Stable identifier used by the API.')}>
              <Input
                value={form.key}
                onChange={(event) => setForm((current) => ({ ...current, key: event.target.value }))}
                placeholder="warranty_months"
              />
            </Field>
          ) : null}
          <Field label={t('Field label')}>
            <Input
              value={form.label}
              onChange={(event) => setForm((current) => ({ ...current, label: event.target.value }))}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Field type')}>
              <Select
                value={form.type}
                onChange={(event) =>
                  setForm((current) => ({ ...current, type: event.target.value as CustomFieldType }))
                }
              >
                {CUSTOM_FIELD_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {t(type.label)}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="space-y-2 pt-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-ink-soft">{t('Required')}</span>
                <Switch
                  checked={form.required}
                  onChange={(checked) => setForm((current) => ({ ...current, required: checked }))}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-ink-soft">{t('Public')}</span>
                <Switch
                  checked={form.isPublic}
                  onChange={(checked) => setForm((current) => ({ ...current, isPublic: checked }))}
                />
              </div>
            </div>
          </div>
          {form.type === 'select' ? (
            <Field label={t('Options')} hint={t('One option per line or comma separated.')}>
              <Textarea
                value={form.options}
                onChange={(event) =>
                  setForm((current) => ({ ...current, options: event.target.value }))
                }
              />
            </Field>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={t('Delete field')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              {t('Cancel')}
            </Button>
            <Button variant="danger" loading={busy} onClick={remove}>
              {t('Delete')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-soft">
          {t('Remove')} <span className="font-medium text-ink">{deleting?.label}</span>?
        </p>
        <p className="mt-2 text-[12px] text-muted">
          {t('Stored values for this field are deleted with it.')}
        </p>
      </Modal>
    </div>
  );
}

function SettingsContent() {
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const tab = params.get('tab') ?? 'administrators';
  const { data } = useApi<{ items: AdminUser[] }>('/users');

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Settings')}
        description={t('Workspace configuration, access control and runtime health.')}
      />
      <Tabs
        tabs={[
          { id: 'administrators', label: t('Administrators'), count: data?.items.length },
          { id: 'channels', label: t('Channels') },
          { id: 'custom-fields', label: t('Custom fields') },
          { id: 'roles', label: t('Roles') },
          { id: 'api-keys', label: t('API keys') },
          { id: 'global', label: t('Global settings') },
          { id: 'system', label: t('System') },
        ]}
        active={tab}
        onChange={(id) => router.push(`/settings/?tab=${id}`)}
      />

      {tab === 'global' ? <GlobalSettingsTab /> : null}
      {tab === 'administrators' ? <AdministratorsTab /> : null}
      {tab === 'channels' ? <ChannelsTab /> : null}
      {tab === 'custom-fields' ? <CustomFieldsTab /> : null}
      {tab === 'roles' ? <RolesTab /> : null}
      {tab === 'api-keys' ? <ApiKeysTab /> : null}
      {tab === 'system' ? <SystemTab /> : null}

      <p className="flex items-center gap-1.5 pt-1 text-[10.5px] text-faint">
        <Icon name="shield" size={11} />
        {t('Arclight is an independent build. Session cookies are HTTP-only and sign-in attempts are rate limited.')}
      </p>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="skeleton h-64 w-full" />}>
        <SettingsContent />
      </Suspense>
    </AppShell>
  );
}
