'use client';

import { useState } from 'react';
import { AppShell } from '@/components/shell';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Input,
  Modal,
  PageHeader,
  SectionHeading,
  Table,
  TableSkeleton,
  Td,
  Textarea,
  Th,
} from '@/components/ui';
import { api, useApi, useDebounced } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useToast } from '@/lib/toast';
import { formatDate } from '@/lib/format';
import type { CustomerGroup, CustomerGroupDetail, CustomerListItem, Paginated } from '@/lib/types';

function GroupFormDrawer({
  group,
  onClose,
  onSaved,
}: {
  group: CustomerGroup | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const { toast } = useToast();
  const [name, setName] = useState(group?.name ?? '');
  const [description, setDescription] = useState(group?.description ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!name.trim()) {
      setError(t('A group name is required'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const payload = { name: name.trim(), description };
      if (group) {
        await api(`/customer-groups/${group.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        toast(t('Customer group updated'), 'success', name);
      } else {
        await api('/customer-groups', { method: 'POST', body: JSON.stringify(payload) });
        toast(t('Customer group created'), 'success', name);
      }
      onSaved();
      onClose();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open
      onClose={onClose}
      title={group ? t('Edit customer group') : t('New customer group')}
      description={t('Groups let you target promotions and segment your customer base.')}
      width={520}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button variant="primary" loading={busy} onClick={submit}>
            {group ? t('Save changes') : t('Create group')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{error}</div>
        ) : null}
        <Field label={t('Group name')}>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('VIP customers')}
          />
        </Field>
        <Field label={t('Description')} hint={t('Visible only in the admin panel.')}>
          <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
      </div>
    </Drawer>
  );
}

function MembersDrawer({
  groupId,
  onClose,
  onChanged,
}: {
  groupId: number;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const { toast } = useToast();
  const { data, loading, error, refetch } = useApi<CustomerGroupDetail>(`/customer-groups/${groupId}`);
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search, 300);
  const term = debounced.trim();
  const results = useApi<Paginated<CustomerListItem>>(
    term ? `/customers?search=${encodeURIComponent(term)}&pageSize=6` : null,
  );
  const [busyId, setBusyId] = useState<number | null>(null);

  const memberIds = new Set((data?.members ?? []).map((member) => member.id));

  async function add(customer: CustomerListItem) {
    setBusyId(customer.id);
    try {
      await api(`/customer-groups/${groupId}/members`, {
        method: 'POST',
        body: JSON.stringify({ customerIds: [customer.id] }),
      });
      toast(t('Customer added to group'), 'success', customer.name);
      setSearch('');
      refetch();
      onChanged();
    } catch (cause) {
      toast(t('Could not add customer'), 'error', (cause as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function remove(customer: { id: number; name: string }) {
    setBusyId(customer.id);
    try {
      await api(`/customer-groups/${groupId}/members/${customer.id}`, { method: 'DELETE' });
      toast(t('Customer removed from group'), 'success', customer.name);
      refetch();
      onChanged();
    } catch (cause) {
      toast(t('Could not remove customer'), 'error', (cause as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Drawer
      open
      onClose={onClose}
      title={data?.name ?? t('Customer group')}
      description={data?.description || t('Manage the customers in this group.')}
      width={560}
    >
      {error ? <ErrorState message={error} onRetry={refetch} /> : null}
      {loading && !data ? (
        <TableSkeleton rows={4} columns={2} />
      ) : !data ? null : (
        <div className="space-y-5">
          <div className="rounded-lg border border-line bg-elevated p-3">
            <p className="text-[11px] uppercase tracking-[0.06em] text-muted">{t('Add a customer')}</p>
            <div className="mt-2">
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('Search by name or email…')}
              />
            </div>
            {term ? (
              <div className="mt-2 overflow-hidden rounded-lg border border-line bg-white">
                {(results.data?.items ?? []).length === 0 ? (
                  <p className="px-3 py-3 text-[12px] text-muted">
                    {results.loading ? t('Searching…') : t('No matching customers')}
                  </p>
                ) : (
                  (results.data?.items ?? []).map((customer) => (
                    <div
                      key={customer.id}
                      className="flex items-center gap-2.5 border-b border-line px-3 py-2 last:border-b-0"
                    >
                      <Avatar name={customer.name} size={26} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-medium text-ink">{customer.name}</p>
                        <p className="truncate text-[11px] text-faint">{customer.email}</p>
                      </div>
                      <Button
                        size="sm"
                        variant={memberIds.has(customer.id) ? 'subtle' : 'secondary'}
                        disabled={memberIds.has(customer.id)}
                        loading={busyId === customer.id}
                        onClick={() => add(customer)}
                      >
                        {memberIds.has(customer.id) ? t('In group') : t('Add')}
                      </Button>
                    </div>
                  ))
                )}
              </div>
            ) : null}
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">{t('Members')}</p>
              <Badge tone="gray">{data.members.length}</Badge>
            </div>
            {data.members.length === 0 ? (
              <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-[12px] text-muted">
                {t('No customers in this group yet.')}
              </p>
            ) : (
              <div className="overflow-hidden rounded-lg border border-line">
                {data.members.map((member) => (
                  <div
                    key={member.id}
                    className="flex items-center gap-2.5 border-b border-line px-3 py-2.5 last:border-b-0"
                  >
                    <Avatar name={member.name} size={30} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-medium text-ink">{member.name}</p>
                      <p className="truncate text-[11px] text-faint">{member.email}</p>
                    </div>
                    <span className="hidden text-[10.5px] text-faint sm:block">
                      {t('joined {date}', { date: formatDate(member.joinedAt) })}
                    </span>
                    <IconButton
                      icon="x"
                      label={t('Remove {name}', { name: member.name })}
                      disabled={busyId === member.id}
                      className="text-rose-600 hover:bg-rose-50"
                      onClick={() => remove(member)}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
}

export default function CustomerGroupsPage() {
  const { t } = useI18n();
  const { toast } = useToast();
  const { data, loading, error, refetch } = useApi<{ items: CustomerGroup[] }>('/customer-groups');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerGroup | null>(null);
  const [membersId, setMembersId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<CustomerGroup | null>(null);
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api(`/customer-groups/${deleting.id}`, { method: 'DELETE' });
      toast(t('Customer group deleted'), 'success', deleting.name);
      setDeleting(null);
      refetch();
    } catch (cause) {
      toast(t('Could not delete group'), 'error', (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const items = data?.items ?? [];
  const totalMembers = items.reduce((sum, group) => sum + group.memberCount, 0);

  return (
    <AppShell>
      <div className="space-y-4">
        <PageHeader
          title={t('Customer groups')}
          description={t('Segment customers for promotions, pricing and targeted campaigns.')}
          meta={<Badge tone="gray">{t('{count} groups', { count: items.length })}</Badge>}
          actions={
            <Button
              variant="primary"
              icon="plus"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              {t('New group')}
            </Button>
          }
        />

        <div className="grid gap-3 sm:grid-cols-3">
          <Card className="px-4 py-3">
            <p className="text-[11px] text-muted">{t('Groups')}</p>
            <p className="mt-0.5 text-[20px] font-semibold tabular-nums text-ink">{items.length}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-[11px] text-muted">{t('Memberships')}</p>
            <p className="mt-0.5 text-[20px] font-semibold tabular-nums text-ink">{totalMembers}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-[11px] text-muted">{t('Largest group')}</p>
            <p className="mt-0.5 truncate text-[14px] font-semibold text-ink">
              {[...items].sort((a, b) => b.memberCount - a.memberCount)[0]?.name ?? '—'}
            </p>
          </Card>
        </div>

        <Card>
          <SectionHeading
            title={t('All groups')}
            description={t('Members can belong to more than one group.')}
          />
          {error ? <ErrorState message={error} onRetry={refetch} /> : null}
          {loading && !data ? (
            <TableSkeleton rows={3} columns={4} />
          ) : items.length === 0 ? (
            <EmptyState
              icon="grid"
              title={t('No customer groups yet')}
              description={t('Create a group to start segmenting your customers.')}
              action={
                <Button
                  variant="primary"
                  icon="plus"
                  onClick={() => {
                    setEditing(null);
                    setFormOpen(true);
                  }}
                >
                  {t('New group')}
                </Button>
              }
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{t('Group')}</Th>
                  <Th align="right">{t('Members')}</Th>
                  <Th>{t('Created')}</Th>
                  <Th align="right">{t('Actions')}</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((group) => (
                  <tr key={group.id} className="transition hover:bg-canvas/60">
                    <Td>
                      <p className="font-medium text-ink">{group.name}</p>
                      <p className="mt-0.5 max-w-[520px] text-[11.5px] text-muted">{group.description}</p>
                    </Td>
                    <Td align="right">
                      <Badge tone={group.memberCount > 0 ? 'blue' : 'gray'}>{group.memberCount}</Badge>
                    </Td>
                    <Td>
                      <span className="text-[12px] text-muted">{formatDate(group.createdAt)}</span>
                    </Td>
                    <Td align="right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => setMembersId(group.id)}>
                          {t('Manage members')}
                        </Button>
                        <IconButton
                          icon="edit"
                          label={t('Edit {name}', { name: group.name })}
                          onClick={() => {
                            setEditing(group);
                            setFormOpen(true);
                          }}
                        />
                        <IconButton
                          icon="trash"
                          label={t('Delete {name}', { name: group.name })}
                          className="text-rose-600 hover:bg-rose-50"
                          onClick={() => setDeleting(group)}
                        />
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>

      {formOpen ? (
        <GroupFormDrawer
          group={editing}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
          onSaved={refetch}
        />
      ) : null}

      {membersId !== null ? (
        <MembersDrawer groupId={membersId} onClose={() => setMembersId(null)} onChanged={refetch} />
      ) : null}

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={t('Delete customer group')}
        description={t('Customers keep their records; only the group assignment is removed.')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              {t('Cancel')}
            </Button>
            <Button variant="danger" loading={busy} onClick={remove}>
              {t('Delete group')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-soft">
          {t('Remove')} <span className="font-medium text-ink">{deleting?.name}</span>{' '}
          {t('and its {count} memberships?', { count: deleting?.memberCount ?? 0 })}
        </p>
      </Modal>
    </AppShell>
  );
}
