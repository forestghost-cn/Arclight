'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/shell';
import { Icon } from '@/components/icons';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  SectionHeading,
  Table,
  TableSkeleton,
  Td,
  Th,
} from '@/components/ui';
import { CustomFieldInputs } from '@/components/custom-fields';
import { api, useApi, useDebounced } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useToast } from '@/lib/toast';
import { formatDate, money, relativeTime, stateLabel, stateTone } from '@/lib/format';
import type {
  CustomFieldDef,
  CustomFieldValues,
  CustomerDetail,
  CustomerListItem,
  Paginated,
} from '@/lib/types';

function CustomerDrawer({ id, onClose }: { id: number; onClose: () => void }) {
  const { data, loading, error, refetch } = useApi<CustomerDetail>(`/customers/${id}`);
  const { data: fieldData } = useApi<{ items: CustomFieldDef[] }>('/custom-fields?entity=customer');
  const { t } = useI18n();
  const { toast } = useToast();
  const router = useRouter();
  const customFieldDefs = fieldData?.items ?? [];
  const [customValues, setCustomValues] = useState<CustomFieldValues>({});
  const [customBusy, setCustomBusy] = useState(false);

  useEffect(() => {
    setCustomValues({ ...(data?.customFields ?? {}) });
  }, [data?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function saveCustomFields() {
    setCustomBusy(true);
    try {
      await api(`/customers/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ customFields: customValues }),
      });
      toast(t('Customer saved'), 'success', data?.name);
      refetch();
    } catch (cause) {
      toast(t('Could not save customer'), 'error', (cause as Error).message);
    } finally {
      setCustomBusy(false);
    }
  }

  return (
    <Drawer
      open
      onClose={onClose}
      title={t('Customer')}
      description={data?.email ?? t('Loading profile…')}
      width={560}
    >
      {loading && !data ? (
        <TableSkeleton rows={4} columns={3} />
      ) : error || !data ? (
        <ErrorState message={error ?? t('Customer not found')} />
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <Avatar name={data.name} size={46} />
            <div>
              <p className="text-[15px] font-semibold text-ink">{data.name}</p>
              <p className="text-[12px] text-muted">{data.phone ?? t('No phone on file')}</p>
            </div>
          </div>

          {data.groups.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {data.groups.map((group) => (
                <Badge key={group.id} tone="violet">
                  {group.name}
                </Badge>
              ))}
            </div>
          ) : null}

          <div className="grid grid-cols-3 gap-2">
            {[
              { label: t('Orders'), value: String(data.orderCount) },
              { label: t('Total spent'), value: money(data.totalSpentCents) },
              { label: t('Customer since'), value: formatDate(data.createdAt) },
            ].map((item) => (
              <div key={item.label} className="rounded-lg border border-line bg-elevated p-3">
                <p className="text-[10.5px] text-muted">{item.label}</p>
                <p className="mt-1 text-[14px] font-semibold tabular-nums text-ink">{item.value}</p>
              </div>
            ))}
          </div>

          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
              {t('Addresses')}
            </p>
            {data.addresses.length === 0 ? (
              <p className="rounded-lg border border-dashed border-line px-3 py-4 text-[12px] text-muted">
                {t('No addresses saved')}
              </p>
            ) : (
              <div className="space-y-2">
                {data.addresses.map((address) => (
                  <div key={address.id} className="rounded-lg border border-line px-3 py-2.5 text-[12px] leading-5">
                    <div className="flex items-center justify-between">
                      <p className="font-medium text-ink">{address.fullName}</p>
                      {address.isDefault ? <Badge tone="green">{t('Default')}</Badge> : null}
                    </div>
                    <p className="text-ink-soft">
                      {address.street}, {address.city}
                      {address.province ? `, ${address.province}` : ''} {address.postalCode}
                    </p>
                    <p className="text-muted">{address.country}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                {t('Custom fields')}
              </p>
              {customFieldDefs.length > 0 ? (
                <Button size="sm" variant="secondary" loading={customBusy} onClick={saveCustomFields}>
                  {t('Save')}
                </Button>
              ) : null}
            </div>
            <CustomFieldInputs
              definitions={customFieldDefs}
              values={customValues}
              onChange={(key, value) =>
                setCustomValues((current) => ({ ...current, [key]: value }))
              }
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                {t('Recent orders')}
              </p>
              <span className="text-[11px] text-muted">
                {t('{count} shown', { count: data.orders.length })}
              </span>
            </div>
            <div className="overflow-hidden rounded-lg border border-line">
              {data.orders.length === 0 ? (
                <p className="px-3 py-6 text-center text-[12px] text-muted">{t('No orders yet')}</p>
              ) : (
                <Table className="min-w-0">
                  <tbody className="divide-y divide-line">
                    {data.orders.map((order) => (
                      <tr
                        key={order.id}
                        onClick={() => router.push(`/orders/?id=${order.id}`)}
                        className="cursor-pointer transition hover:bg-canvas/60"
                      >
                        <Td>
                          <p className="text-[12.5px] font-medium text-ink">{order.code}</p>
                          <p className="text-[10.5px] text-faint">{formatDate(order.placedAt)}</p>
                        </Td>
                        <Td align="right" className="text-[12px] tabular-nums">
                          {money(order.totalCents)}
                        </Td>
                        <Td align="right">
                          <Badge tone={stateTone(order.state)}>{stateLabel(order.state)}</Badge>
                        </Td>
                        <Td className="w-6">
                          <Icon name="chevronRight" size={13} className="text-faint" />
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </div>
          </div>
        </div>
      )}
    </Drawer>
  );
}

function CreateCustomerModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const { t } = useI18n();
  const { toast } = useToast();
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await api('/customers', {
        method: 'POST',
        body: JSON.stringify({ email, firstName, lastName, phone: phone || undefined }),
      });
      toast(t('Customer added'), 'success', `${firstName} ${lastName}`);
      setEmail('');
      setFirstName('');
      setLastName('');
      setPhone('');
      onCreated();
      onClose();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('Add customer')}
      description={t('Create a customer record without an order.')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button variant="primary" loading={busy} onClick={submit}>
            {t('Add customer')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{error}</div>
        ) : null}
        <Field label={t('Email')}>
          <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('First name')}>
            <Input value={firstName} onChange={(event) => setFirstName(event.target.value)} />
          </Field>
          <Field label={t('Last name')}>
            <Input value={lastName} onChange={(event) => setLastName(event.target.value)} />
          </Field>
        </div>
        <Field label={t('Phone (optional)')}>
          <Input value={phone} onChange={(event) => setPhone(event.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function CustomersContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const detailId = searchParams.get('id');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search, 300);
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);

  const query = new URLSearchParams();
  if (debouncedSearch.trim()) query.set('search', debouncedSearch.trim());
  query.set('page', String(page));
  query.set('pageSize', '12');

  const { data, loading, error, refetch } = useApi<Paginated<CustomerListItem>>(`/customers?${query.toString()}`);
  const items = data?.items ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Customers')}
        description={t('Every buyer, their spend and their order history.')}
        meta={<Badge tone="gray">{t('{count} customers', { count: data?.total ?? 0 })}</Badge>}
        actions={
          <Button variant="primary" icon="plus" onClick={() => setCreateOpen(true)}>
            {t('Add customer')}
          </Button>
        }
      />

      <Card>
        <div className="border-b border-line p-3.5">
          <SearchInput
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            placeholder={t('Search name or email…')}
            className="w-full sm:w-[340px]"
          />
        </div>

        {error ? <ErrorState message={error} onRetry={refetch} /> : null}

        {loading && !data ? (
          <TableSkeleton rows={8} columns={5} />
        ) : items.length === 0 ? (
          <EmptyState
            icon="users"
            title={t('No customers found')}
            description={t('Try a different search term.')}
          />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>{t('Customer')}</Th>
                  <Th>{t('Groups')}</Th>
                  <Th align="right">{t('Orders')}</Th>
                  <Th align="right">{t('Total spent')}</Th>
                  <Th>{t('Last order')}</Th>
                  <Th>{t('Joined')}</Th>
                  <Th className="w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((customer) => (
                  <tr
                    key={customer.id}
                    onClick={() => router.push(`/customers/?id=${customer.id}`)}
                    className="group cursor-pointer transition hover:bg-canvas/60"
                  >
                    <Td>
                      <div className="flex items-center gap-2.5">
                        <Avatar name={customer.name} size={32} />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink group-hover:text-brand-700">{customer.name}</p>
                          <p className="truncate text-[11px] text-faint">{customer.email}</p>
                        </div>
                      </div>
                    </Td>
                    <Td>
                      {customer.groups.length === 0 ? (
                        <span className="text-[11.5px] text-faint">—</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {customer.groups.slice(0, 2).map((group) => (
                            <Badge key={group} tone="violet">
                              {group}
                            </Badge>
                          ))}
                          {customer.groups.length > 2 ? (
                            <Badge tone="gray">+{customer.groups.length - 2}</Badge>
                          ) : null}
                        </div>
                      )}
                    </Td>
                    <Td align="right" className="tabular-nums">
                      {customer.orderCount}
                    </Td>
                    <Td align="right" className="font-medium tabular-nums text-ink">
                      {money(customer.totalSpentCents)}
                    </Td>
                    <Td>
                      <span className="text-[12px] text-ink-soft">{relativeTime(customer.lastOrderAt)}</span>
                    </Td>
                    <Td>
                      <span className="text-[12px] text-muted">{formatDate(customer.createdAt)}</span>
                    </Td>
                    <Td>
                      <Icon name="chevronRight" size={15} className="text-faint opacity-0 transition group-hover:opacity-100" />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            {data ? (
              <Pagination
                page={data.page}
                pageCount={data.pageCount}
                total={data.total}
                pageSize={data.pageSize}
                onPage={setPage}
              />
            ) : null}
          </>
        )}
      </Card>

      {detailId ? <CustomerDrawer id={Number(detailId)} onClose={() => router.push('/customers/')} /> : null}

      <CreateCustomerModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={refetch}
      />
    </div>
  );
}

export default function CustomersPage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="skeleton h-64 w-full" />}>
        <CustomersContent />
      </Suspense>
    </AppShell>
  );
}
