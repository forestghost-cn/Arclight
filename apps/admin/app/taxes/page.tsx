'use client';

import { useState } from 'react';
import { AppShell } from '@/components/shell';
import {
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
  Select,
  Switch,
  Table,
  TableSkeleton,
  Tabs,
  Td,
  Th,
} from '@/components/ui';
import { api, useApi } from '@/lib/api';
import { useToast } from '@/lib/toast';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { TaxCategory, TaxRate } from '@/lib/types';

function CategoryDrawer({
  category,
  onClose,
  onSaved,
}: {
  category: TaxCategory | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const { t } = useI18n();
  const [name, setName] = useState(category?.name ?? '');
  const [isDefault, setIsDefault] = useState(category?.isDefault ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!name.trim()) {
      setError(t('A category name is required'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const payload = { name: name.trim(), isDefault };
      if (category) {
        await api(`/tax-categories/${category.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        toast(t('Tax category updated'), 'success', name);
      } else {
        await api('/tax-categories', { method: 'POST', body: JSON.stringify(payload) });
        toast(t('Tax category created'), 'success', name);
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
      title={category ? t('Edit tax category') : t('New tax category')}
      description={t('Categories group products that share the same tax treatment.')}
      width={480}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button variant="primary" loading={busy} onClick={submit}>
            {category ? t('Save changes') : t('Create category')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{error}</div>
        ) : null}
        <Field label={t('Name')}>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('Standard rate')}
          />
        </Field>
        <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2">
          <div>
            <p className="text-[12px] font-medium text-ink-soft">{t('Default category')}</p>
            <p className="text-[10.5px] text-muted">{t('Applied to new products without a category')}</p>
          </div>
          <Switch checked={isDefault} onChange={setIsDefault} />
        </div>
      </div>
    </Drawer>
  );
}

function RateDrawer({
  rate,
  categories,
  zones,
  onClose,
  onSaved,
}: {
  rate: TaxRate | null;
  categories: TaxCategory[];
  zones: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const { t } = useI18n();
  const fallbackCategory = categories.find((category) => category.isDefault) ?? categories[0];
  const [name, setName] = useState(rate?.name ?? '');
  const [categoryId, setCategoryId] = useState(String(rate?.categoryId ?? fallbackCategory?.id ?? ''));
  const [zone, setZone] = useState(rate?.zone ?? zones[0] ?? 'United States');
  const [value, setValue] = useState(String(rate?.rate ?? 8));
  const [enabled, setEnabled] = useState(rate?.enabled ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!name.trim()) {
      setError(t('A rate name is required'));
      return;
    }
    if (!categoryId) {
      setError(t('Choose a tax category'));
      return;
    }
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100) {
      setError(t('Enter a rate between 0 and 100'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const payload = {
        name: name.trim(),
        categoryId: Number(categoryId),
        zone,
        rate: numeric,
        enabled,
      };
      if (rate) {
        await api(`/tax-rates/${rate.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        toast(t('Tax rate updated'), 'success', name);
      } else {
        await api('/tax-rates', { method: 'POST', body: JSON.stringify(payload) });
        toast(t('Tax rate created'), 'success', name);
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
      title={rate ? t('Edit tax rate') : t('New tax rate')}
      description={t('Rates are matched by zone and tax category at checkout.')}
      width={520}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button variant="primary" loading={busy} onClick={submit}>
            {rate ? t('Save changes') : t('Create rate')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{error}</div>
        ) : null}
        <Field label={t('Name')}>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('US sales tax')}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Category')}>
            <Select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Zone')}>
            <Select value={zone} onChange={(event) => setZone(event.target.value)}>
              {zones.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Rate (%)')} hint={t('Applied to the line subtotal.')}>
            <Input
              type="number"
              min="0"
              max="100"
              step="0.001"
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </Field>
          <div className="flex items-end pb-1">
            <div className="flex w-full items-center justify-between rounded-lg border border-line px-3 py-2">
              <div>
                <p className="text-[12px] font-medium text-ink-soft">{t('Enabled')}</p>
                <p className="text-[10.5px] text-muted">{t('Active for this zone')}</p>
              </div>
              <Switch checked={enabled} onChange={setEnabled} />
            </div>
          </div>
        </div>
      </div>
    </Drawer>
  );
}

export default function TaxesPage() {
  const { toast } = useToast();
  const { t } = useI18n();
  const [tab, setTab] = useState<'categories' | 'rates'>('categories');

  const categoriesApi = useApi<{ items: TaxCategory[]; zones: string[] }>('/tax-categories');
  const ratesApi = useApi<{ items: TaxRate[]; zones: string[] }>('/tax-rates');

  const categories = categoriesApi.data?.items ?? [];
  const rates = ratesApi.data?.items ?? [];
  const zones = categoriesApi.data?.zones ?? ratesApi.data?.zones ?? [];

  const [categoryOpen, setCategoryOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<TaxCategory | null>(null);
  const [rateOpen, setRateOpen] = useState(false);
  const [editingRate, setEditingRate] = useState<TaxRate | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<TaxCategory | null>(null);
  const [deletingRate, setDeletingRate] = useState<TaxRate | null>(null);
  const [busy, setBusy] = useState(false);

  function refreshAll() {
    categoriesApi.refetch();
    ratesApi.refetch();
  }

  async function setDefault(category: TaxCategory) {
    try {
      await api(`/tax-categories/${category.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isDefault: true }),
      });
      toast(t('Default category updated'), 'success', category.name);
      categoriesApi.refetch();
    } catch (cause) {
      toast(t('Could not update category'), 'error', (cause as Error).message);
    }
  }

  async function toggleRate(rate: TaxRate) {
    try {
      await api(`/tax-rates/${rate.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !rate.enabled }),
      });
      toast(rate.enabled ? t('Tax rate disabled') : t('Tax rate enabled'), 'success', rate.name);
      ratesApi.refetch();
    } catch (cause) {
      toast(t('Could not update tax rate'), 'error', (cause as Error).message);
    }
  }

  async function removeCategory() {
    if (!deletingCategory) return;
    setBusy(true);
    try {
      await api(`/tax-categories/${deletingCategory.id}`, { method: 'DELETE' });
      toast(t('Tax category deleted'), 'success', deletingCategory.name);
      setDeletingCategory(null);
      refreshAll();
    } catch (cause) {
      toast(t('Could not delete category'), 'error', (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function removeRate() {
    if (!deletingRate) return;
    setBusy(true);
    try {
      await api(`/tax-rates/${deletingRate.id}`, { method: 'DELETE' });
      toast(t('Tax rate deleted'), 'success', deletingRate.name);
      setDeletingRate(null);
      refreshAll();
    } catch (cause) {
      toast(t('Could not delete tax rate'), 'error', (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <div className="space-y-4">
        <PageHeader
          title={t('Taxes')}
          description={t('Tax categories group products, rates apply per zone at checkout.')}
          meta={
            <Badge tone="gray">
              {t('{categories} categories · {rates} rates', {
                categories: categories.length,
                rates: rates.length,
              })}
            </Badge>
          }
          actions={
            <Button
              variant="primary"
              icon="plus"
              onClick={() => {
                if (tab === 'categories') {
                  setEditingCategory(null);
                  setCategoryOpen(true);
                } else {
                  setEditingRate(null);
                  setRateOpen(true);
                }
              }}
            >
              {tab === 'categories' ? t('New category') : t('New rate')}
            </Button>
          }
        />

        <Tabs
          tabs={[
            { id: 'categories', label: t('Tax categories'), count: categories.length },
            { id: 'rates', label: t('Tax rates'), count: rates.length },
          ]}
          active={tab}
          onChange={(id) => setTab(id as 'categories' | 'rates')}
        />

        {tab === 'categories' ? (
          <Card>
            {categoriesApi.error ? (
              <ErrorState message={categoriesApi.error} onRetry={categoriesApi.refetch} />
            ) : null}
            {categoriesApi.loading && !categoriesApi.data ? (
              <TableSkeleton rows={3} columns={4} />
            ) : categories.length === 0 ? (
              <EmptyState
                icon="sliders"
                title={t('No tax categories')}
                description={t('Create a category before adding tax rates.')}
                action={
                  <Button
                    variant="primary"
                    icon="plus"
                    onClick={() => {
                      setEditingCategory(null);
                      setCategoryOpen(true);
                    }}
                  >
                    {t('New category')}
                  </Button>
                }
              />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>{t('Category')}</Th>
                    <Th align="right">{t('Rates')}</Th>
                    <Th>{t('Created')}</Th>
                    <Th align="right">{t('Actions')}</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {categories.map((category) => (
                    <tr key={category.id} className="transition hover:bg-canvas/60">
                      <Td>
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-ink">{category.name}</span>
                          {category.isDefault ? <Badge tone="blue">{t('Default')}</Badge> : null}
                        </div>
                      </Td>
                      <Td align="right">
                        <span className="text-[12px] tabular-nums text-ink-soft">{category.rateCount}</span>
                      </Td>
                      <Td>
                        <span className="text-[12px] text-muted">{formatDate(category.createdAt)}</span>
                      </Td>
                      <Td align="right">
                        <div className="flex items-center justify-end gap-1.5">
                          {!category.isDefault ? (
                            <Button size="sm" variant="ghost" onClick={() => setDefault(category)}>
                              {t('Set default')}
                            </Button>
                          ) : null}
                          <IconButton
                            icon="edit"
                            label={t('Edit {name}', { name: category.name })}
                            onClick={() => {
                              setEditingCategory(category);
                              setCategoryOpen(true);
                            }}
                          />
                          <IconButton
                            icon="trash"
                            label={t('Delete {name}', { name: category.name })}
                            className="text-rose-600 hover:bg-rose-50"
                            onClick={() => setDeletingCategory(category)}
                          />
                        </div>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        ) : (
          <Card>
            {ratesApi.error ? <ErrorState message={ratesApi.error} onRetry={ratesApi.refetch} /> : null}
            {ratesApi.loading && !ratesApi.data ? (
              <TableSkeleton rows={4} columns={5} />
            ) : rates.length === 0 ? (
              <EmptyState
                icon="sliders"
                title={t('No tax rates')}
                description={t('Add a rate for each zone you sell into.')}
                action={
                  <Button
                    variant="primary"
                    icon="plus"
                    onClick={() => {
                      setEditingRate(null);
                      setRateOpen(true);
                    }}
                  >
                    {t('New rate')}
                  </Button>
                }
              />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>{t('Rate')}</Th>
                    <Th>{t('Category')}</Th>
                    <Th>{t('Zone')}</Th>
                    <Th align="right">{t('Rate')}</Th>
                    <Th>{t('Status')}</Th>
                    <Th align="right">{t('Actions')}</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rates.map((rate) => (
                    <tr key={rate.id} className="transition hover:bg-canvas/60">
                      <Td>
                        <p className="font-medium text-ink">{rate.name}</p>
                        <p className="mt-0.5 text-[10.5px] text-faint">
                          {t('created {date}', { date: formatDate(rate.createdAt) })}
                        </p>
                      </Td>
                      <Td>
                        <span className="text-[12.5px] text-ink-soft">{rate.categoryName}</span>
                      </Td>
                      <Td>
                        <span className="text-[12px] text-muted">{rate.zone}</span>
                      </Td>
                      <Td align="right">
                        <span className="text-[12.5px] font-medium tabular-nums text-ink">
                          {rate.rate.toFixed(rate.rate % 1 === 0 ? 0 : 2)}%
                        </span>
                      </Td>
                      <Td>
                        <div className="flex items-center gap-2">
                          <Switch
                            checked={rate.enabled}
                            onChange={() => toggleRate(rate)}
                            label={t('Toggle {name}', { name: rate.name })}
                          />
                          <span className="text-[11.5px] text-muted">
                            {rate.enabled ? t('Enabled') : t('Disabled')}
                          </span>
                        </div>
                      </Td>
                      <Td align="right">
                        <div className="flex items-center justify-end gap-1.5">
                          <IconButton
                            icon="edit"
                            label={t('Edit {name}', { name: rate.name })}
                            onClick={() => {
                              setEditingRate(rate);
                              setRateOpen(true);
                            }}
                          />
                          <IconButton
                            icon="trash"
                            label={t('Delete {name}', { name: rate.name })}
                            className="text-rose-600 hover:bg-rose-50"
                            onClick={() => setDeletingRate(rate)}
                          />
                        </div>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        )}
      </div>

      {categoryOpen ? (
        <CategoryDrawer
          category={editingCategory}
          onClose={() => {
            setCategoryOpen(false);
            setEditingCategory(null);
          }}
          onSaved={refreshAll}
        />
      ) : null}

      {rateOpen ? (
        <RateDrawer
          rate={editingRate}
          categories={categories}
          zones={zones}
          onClose={() => {
            setRateOpen(false);
            setEditingRate(null);
          }}
          onSaved={refreshAll}
        />
      ) : null}

      <Modal
        open={Boolean(deletingCategory)}
        onClose={() => setDeletingCategory(null)}
        title={t('Delete tax category')}
        description={t('All rates in this category are removed as well.')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeletingCategory(null)}>
              {t('Cancel')}
            </Button>
            <Button variant="danger" loading={busy} onClick={removeCategory}>
              {t('Delete category')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-soft">
          {t('Remove')} <span className="font-medium text-ink">{deletingCategory?.name}</span>{' '}
          {t('and its {count} rates?', { count: deletingCategory?.rateCount ?? 0 })}
        </p>
      </Modal>

      <Modal
        open={Boolean(deletingRate)}
        onClose={() => setDeletingRate(null)}
        title={t('Delete tax rate')}
        description={t('Past orders keep the tax that was charged.')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeletingRate(null)}>
              {t('Cancel')}
            </Button>
            <Button variant="danger" loading={busy} onClick={removeRate}>
              {t('Delete rate')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-soft">
          {t('Remove')} <span className="font-medium text-ink">{deletingRate?.name}</span>?
        </p>
      </Modal>
    </AppShell>
  );
}
