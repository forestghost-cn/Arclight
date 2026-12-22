'use client';

import Link from 'next/link';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/shell';
import { Icon } from '@/components/icons';
import { CustomFieldInputs } from '@/components/custom-fields';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  NumberInput,
  PageHeader,
  Pagination,
  SearchInput,
  Select,
  Switch,
  Table,
  TableSkeleton,
  Tabs,
  Td,
  Textarea,
  Th,
} from '@/components/ui';
import { api, useApi, useDebounced } from '@/lib/api';
import { useToast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { cn, formatDate, money } from '@/lib/format';
import type {
  Collection,
  CustomFieldDef,
  CustomFieldValues,
  Facet,
  Paginated,
  ProductDetail,
  ProductListItem,
  Variant,
} from '@/lib/types';

function makeSku(name: string, index: number): string {
  const base = name
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.slice(0, 3))
    .join('')
    .slice(0, 8);
  return `${base || 'SKU'}-${String(index + 1).padStart(2, '0')}`;
}

function productThumb(product: { name: string; featuredAsset: string | null }) {
  if (product.featuredAsset) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={product.featuredAsset}
        alt={product.name}
        className="size-9 shrink-0 rounded-lg border border-line object-cover"
        loading="lazy"
      />
    );
  }
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand-50 to-canvas text-[12px] font-semibold text-brand-700">
      {product.name.slice(0, 2).toUpperCase()}
    </span>
  );
}

/* ------------------------------------------------------------------ create drawer */

function CreateProductDrawer({
  open,
  onClose,
  collections,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  collections: Collection[];
  onCreated: (id: number) => void;
}) {
  const { toast } = useToast();
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [asset, setAsset] = useState('');
  const [sku, setSku] = useState('');
  const [price, setPrice] = useState('49');
  const [stock, setStock] = useState('25');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setDescription('');
    setCollectionId('');
    setAsset('');
    setSku('');
    setPrice('49');
    setStock('25');
    setError(null);
  }, [open]);

  async function submit() {
    if (!name.trim() || !sku.trim()) {
      setError(t('A product name and SKU are required.'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await api<ProductDetail>('/products', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          description,
          featuredAsset: asset.trim(),
          collectionIds: collectionId ? [Number(collectionId)] : [],
          variants: [
            {
              name: 'Default',
              sku: sku.trim(),
              priceCents: Math.max(0, Math.round(Number(price || 0) * 100)),
              stockOnHand: Math.max(0, Math.round(Number(stock || 0))),
              enabled: true,
            },
          ],
        }),
      });
      toast(t('Product created'), 'success', created.name);
      onCreated(created.id);
      onClose();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={t('New product')}
      description={t('Create the product shell now — variants and media can be refined next.')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button variant="primary" loading={saving} onClick={submit}>
            {t('Create product')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{error}</div>
        ) : null}
        <Field label={t('Product name')}>
          <Input
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (!sku) setSku(makeSku(event.target.value, 0));
            }}
            placeholder={t('e.g. Nimbus Wireless Headphones')}
          />
        </Field>
        <Field label={t('Description')}>
          <Textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={t('Short operational description')}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Collection')}>
            <Select value={collectionId} onChange={(event) => setCollectionId(event.target.value)}>
              <option value="">{t('No collection')}</option>
              {collections.map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {collection.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Image URL')}>
            <Input value={asset} onChange={(event) => setAsset(event.target.value)} placeholder="https://…" />
          </Field>
        </div>
        <div className="rounded-xl border border-line bg-elevated p-3.5">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
            {t('First variant')}
          </p>
          <div className="space-y-3">
            <Field label={t('SKU')}>
              <Input value={sku} onChange={(event) => setSku(event.target.value)} placeholder="SKU-01" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('Price (USD)')}>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={price}
                  onChange={(event) => setPrice(event.target.value)}
                />
              </Field>
              <Field label={t('Stock on hand')}>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={stock}
                  onChange={(event) => setStock(event.target.value)}
                />
              </Field>
            </div>
          </div>
        </div>
      </div>
    </Drawer>
  );
}

/* ------------------------------------------------------------------ detail */

interface ProductForm {
  name: string;
  slug: string;
  description: string;
  enabled: boolean;
  featuredAsset: string;
  collectionIds: number[];
  variants: Variant[];
  facetValueIds: number[];
  customFields: CustomFieldValues;
}

function ProductDetailView({
  id,
  collections,
  facets,
  onBack,
  onChanged,
}: {
  id: number;
  collections: Collection[];
  facets: Facet[];
  onBack: () => void;
  onChanged: () => void;
}) {
  const { data, loading, error, refetch } = useApi<ProductDetail>(`/products/${id}`);
  const { data: fieldData } = useApi<{ items: CustomFieldDef[] }>('/custom-fields?entity=product');
  const customFieldDefs = fieldData?.items ?? [];
  const { toast } = useToast();
  const { t } = useI18n();
  const [form, setForm] = useState<ProductForm | null>(null);
  const [tab, setTab] = useState('details');
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [translationLanguage, setTranslationLanguage] = useState('zh');
  const [translation, setTranslation] = useState({ name: '', description: '', slug: '' });
  const [translationBusy, setTranslationBusy] = useState(false);

  const defaultLanguage = data?.defaultLanguage ?? 'en';
  const translationLanguages = ['zh', 'de', 'fr'].filter((language) => language !== defaultLanguage);
  const hasTranslation = (language: string) =>
    Boolean(data?.translations?.some((item) => item.language === language));

  useEffect(() => {
    if (!data) return;
    const options = ['zh', 'de', 'fr'].filter((language) => language !== data.defaultLanguage);
    setTranslationLanguage((current) => (options.includes(current) ? current : options[0]));
  }, [data?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const existing = data?.translations?.find((item) => item.language === translationLanguage);
    setTranslation({
      name: existing?.name ?? '',
      description: existing?.description ?? '',
      slug: existing?.slug ?? '',
    });
  }, [translationLanguage, data]);

  useEffect(() => {
    if (!data) return;
    setForm({
      name: data.name,
      slug: data.slug,
      description: data.description,
      enabled: data.enabled,
      featuredAsset: data.featuredAsset ?? '',
      collectionIds:
        (data.collectionIds ?? []).length > 0
          ? data.collectionIds
          : data.collectionId
            ? [data.collectionId]
            : [],
      variants: data.variants.map((variant) => ({ ...variant })),
      facetValueIds: [...data.facetValueIds],
      customFields: { ...(data.customFields ?? {}) },
    });
  }, [data?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function patchForm(patch: Partial<ProductForm>) {
    setForm((current) => (current ? { ...current, ...patch } : current));
  }

  function patchVariant(index: number, patch: Partial<Variant>) {
    setForm((current) => {
      if (!current) return current;
      const variants = current.variants.map((variant, variantIndex) =>
        variantIndex === index ? { ...variant, ...patch } : variant,
      );
      return { ...current, variants };
    });
  }

  async function save() {
    if (!form) return;
    if (!form.name.trim()) {
      toast(t('Product name is required'), 'error');
      return;
    }
    if (form.variants.length === 0) {
      toast(t('Keep at least one variant'), 'error');
      return;
    }
    setSaving(true);
    try {
      await api(`/products/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: form.name.trim(),
          slug: form.slug.trim() || undefined,
          description: form.description,
          enabled: form.enabled,
          featuredAsset: form.featuredAsset.trim(),
          collectionIds: form.collectionIds,
          variants: form.variants,
          facetValueIds: form.facetValueIds,
          customFields: form.customFields,
        }),
      });
      toast(t('Product saved'), 'success', form.name);
      refetch();
      onChanged();
    } catch (cause) {
      toast(t('Could not save product'), 'error', (cause as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function saveTranslation() {
    if (!translation.name.trim()) {
      toast(t('Translated name is required'), 'error');
      return;
    }
    setTranslationBusy(true);
    try {
      await api(`/products/${id}/translations/${translationLanguage}`, {
        method: 'PUT',
        body: JSON.stringify(translation),
      });
      toast(t('Translation saved'), 'success', translationLanguage.toUpperCase());
      refetch();
      onChanged();
    } catch (cause) {
      toast(t('Could not save translation'), 'error', (cause as Error).message);
    } finally {
      setTranslationBusy(false);
    }
  }

  async function removeTranslation() {
    setTranslationBusy(true);
    try {
      await api(`/products/${id}/translations/${translationLanguage}`, { method: 'DELETE' });
      toast(t('Translation removed'), 'success', translationLanguage.toUpperCase());
      refetch();
      onChanged();
    } catch (cause) {
      toast(t('Could not remove translation'), 'error', (cause as Error).message);
    } finally {
      setTranslationBusy(false);
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await api(`/products/${id}`, { method: 'DELETE' });
      toast(t('Product deleted'), 'success');
      onChanged();
      onBack();
    } catch (cause) {
      toast(t('Could not delete product'), 'error', (cause as Error).message);
    } finally {
      setDeleting(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="skeleton h-8 w-64" />
        <Card className="p-6">
          <TableSkeleton rows={4} columns={3} />
        </Card>
      </div>
    );
  }

  if (error || !data || !form) {
    return (
      <Card>
        <ErrorState message={error ?? t('Product not found')} onRetry={refetch} />
        <div className="flex justify-center pb-6">
          <Button variant="secondary" icon="arrowLeft" onClick={onBack}>
            {t('Back to products')}
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="mb-2 inline-flex items-center gap-1.5 text-[12px] text-muted transition hover:text-ink"
          >
            <Icon name="arrowLeft" size={13} />
            {t('Products')}
          </button>
          <div className="flex items-center gap-2.5">
            <h1 className="truncate text-[22px] font-semibold tracking-[-0.02em] text-ink">{form.name}</h1>
            <Badge tone={form.enabled ? 'green' : 'gray'} dot>
              {form.enabled ? t('Published') : t('Draft')}
            </Badge>
          </div>
          <p className="mt-1 text-[12px] text-muted">
            /{form.slug} · {t('{count} variants', { count: data.variants.length })} ·{' '}
            {t('updated {date}', { date: formatDate(data.updatedAt) })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="dangerGhost" icon="trash" onClick={() => setDeleteOpen(true)}>
            {t('Delete')}
          </Button>
          <Button variant="primary" icon="check" loading={saving} onClick={save}>
            {t('Save changes')}
          </Button>
        </div>
      </div>

      <Card>
        <div className="px-5 pt-3">
          <Tabs
            tabs={[
              { id: 'details', label: t('Details') },
              { id: 'variants', label: t('Variants'), count: form.variants.length },
              { id: 'facets', label: t('Facets'), count: form.facetValueIds.length },
              { id: 'custom-fields', label: t('Custom fields'), count: customFieldDefs.length },
              { id: 'translations', label: t('Translations'), count: data.translations?.length ?? 0 },
              { id: 'media', label: t('Media') },
            ]}
            active={tab}
            onChange={setTab}
          />
        </div>

        {tab === 'details' ? (
          <div className="grid gap-5 p-5 lg:grid-cols-[1fr_280px]">
            <div className="space-y-4">
              <Field label={t('Name')}>
                <Input value={form.name} onChange={(event) => patchForm({ name: event.target.value })} />
              </Field>
              <Field
                label={t('Slug')}
                hint={t('Used in storefront URLs. Changing it can break existing links.')}
              >
                <Input value={form.slug} onChange={(event) => patchForm({ slug: event.target.value })} />
              </Field>
              <Field label={t('Description')}>
                <Textarea
                  value={form.description}
                  onChange={(event) => patchForm({ description: event.target.value })}
                  className="min-h-[140px]"
                />
              </Field>
            </div>
            <div className="space-y-4">
              <div className="rounded-xl border border-line bg-elevated p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                  {t('Organisation')}
                </p>
                <div className="mt-3 space-y-3">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <p className="text-[12px] font-medium text-ink-soft">
                        {t('Collections')}
                      </p>
                      <span className="text-[10.5px] text-faint">
                        {t('{count} selected', { count: form.collectionIds.length })}
                      </span>
                    </div>
                    {collections.length === 0 ? (
                      <p className="text-[11.5px] text-muted">{t('No collections yet')}</p>
                    ) : (
                      <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-line bg-white p-2">
                        {collections.map((collection) => (
                          <div
                            key={collection.id}
                            style={{ paddingLeft: collection.depth * 14 }}
                            className="flex items-center justify-between gap-2"
                          >
                            <Checkbox
                              checked={form.collectionIds.includes(collection.id)}
                              onChange={(checked) =>
                                patchForm({
                                  collectionIds: checked
                                    ? [...form.collectionIds, collection.id]
                                    : form.collectionIds.filter((item) => item !== collection.id),
                                })
                              }
                              label={collection.name}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[12px] font-medium text-ink-soft">{t('Published')}</p>
                      <p className="text-[10.5px] text-muted">{t('Visible on the storefront')}</p>
                    </div>
                    <Switch checked={form.enabled} onChange={(value) => patchForm({ enabled: value })} />
                  </div>
                </div>
              </div>
              <div className="rounded-xl border border-line p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                  {t('Inventory')}
                </p>
                <div className="mt-2.5 flex items-baseline gap-1.5">
                  <span className="text-[20px] font-semibold tabular-nums text-ink">
                    {form.variants.reduce((sum, variant) => sum + variant.stockOnHand, 0)}
                  </span>
                  <span className="text-[11px] text-muted">{t('units on hand')}</span>
                </div>
                <p className="mt-1 text-[11px] text-faint">
                  {t('Across {count} variants', { count: form.variants.length })}
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {tab === 'variants' ? (
          <div className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[12px] text-muted">
                {t('Each variant has its own SKU, price and stock level.')}
              </p>
              <Button
                size="sm"
                icon="plus"
                onClick={() =>
                  setForm((current) =>
                    current
                      ? {
                          ...current,
                          variants: [
                            ...current.variants,
                            {
                              name: 'New variant',
                              sku: makeSku(current.name, current.variants.length),
                              priceCents: current.variants[0]?.priceCents ?? 0,
                              stockOnHand: 0,
                              enabled: true,
                            },
                          ],
                        }
                      : current,
                  )
                }
              >
                {t('Add variant')}
              </Button>
            </div>
            <div className="space-y-3">
              {form.variants.map((variant, index) => (
                <div
                  key={variant.id ?? `new-${index}`}
                  className="grid gap-3 rounded-xl border border-line p-3 md:grid-cols-[1.4fr_1fr_0.8fr_0.8fr_auto]"
                >
                  <Field label={index === 0 ? t('Variant name') : undefined}>
                    <Input
                      value={variant.name}
                      onChange={(event) => patchVariant(index, { name: event.target.value })}
                    />
                  </Field>
                  <Field label={index === 0 ? t('SKU') : undefined}>
                    <Input
                      value={variant.sku}
                      onChange={(event) => patchVariant(index, { sku: event.target.value })}
                    />
                  </Field>
                  <Field label={index === 0 ? t('Price') : undefined}>
                    <NumberInput
                      min={0}
                      step="0.01"
                      value={variant.priceCents / 100}
                      onChange={(value) =>
                        patchVariant(index, { priceCents: Math.round(value * 100) })
                      }
                    />
                  </Field>
                  <Field label={index === 0 ? t('Stock') : undefined}>
                    <NumberInput
                      min={0}
                      step="1"
                      value={variant.stockOnHand}
                      onChange={(value) => patchVariant(index, { stockOnHand: Math.round(value) })}
                    />
                  </Field>
                  <div className="flex items-end gap-1 pb-1.5">
                    <Switch
                      checked={variant.enabled}
                      onChange={(value) => patchVariant(index, { enabled: value })}
                      label={t('Variant enabled')}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="trash"
                      className="text-rose-600 hover:bg-rose-50"
                      disabled={form.variants.length <= 1}
                      onClick={() =>
                        setForm((current) =>
                          current
                            ? { ...current, variants: current.variants.filter((_, item) => item !== index) }
                            : current,
                        )
                      }
                    >
                      <span className="sr-only">{t('Remove')}</span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {tab === 'media' ? (
          <div className="grid gap-5 p-5 md:grid-cols-[220px_1fr]">
            <div className="overflow-hidden rounded-xl border border-line bg-elevated">
              {form.featuredAsset ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={form.featuredAsset} alt={form.name} className="aspect-square w-full object-cover" />
              ) : (
                <div className="flex aspect-square items-center justify-center text-[12px] text-muted">
                  {t('No image')}
                </div>
              )}
            </div>
            <div className="space-y-3">
              <Field
                label={t('Featured image URL')}
                hint={t('The cloud runtime has no persistent disk, so media is referenced by URL.')}
              >
                <Input
                  value={form.featuredAsset}
                  onChange={(event) => patchForm({ featuredAsset: event.target.value })}
                  placeholder="https://…"
                />
              </Field>
              <div className="rounded-lg border border-line bg-canvas/60 px-3 py-2.5 text-[11.5px] leading-5 text-muted">
                {t(
                  'Product images are stored as remote URLs. Swap in an object storage bucket (S3, R2, Supabase Storage) when you need uploads.',
                )}
              </div>
            </div>
          </div>
        ) : null}
        {tab === 'facets' ? (
          <div className="p-5">
            <p className="mb-4 text-[12px] text-muted">
              {t('Facet values drive storefront filtering and internal segmentation.')}
            </p>
            {facets.length === 0 ? (
              <p className="py-8 text-center text-[12.5px] text-muted">{t('No facets defined yet.')}</p>
            ) : (
              <div className="space-y-5">
                {facets.map((facet) => (
                  <div key={facet.id}>
                    <div className="mb-2 flex items-center gap-2">
                      <p className="text-[12px] font-semibold text-ink">{facet.name}</p>
                      <span className="font-mono text-[10.5px] text-faint">{facet.code}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {facet.values.map((value) => {
                        const selected = form.facetValueIds.includes(value.id);
                        return (
                          <button
                            key={value.id}
                            type="button"
                            onClick={() =>
                              setForm((current) =>
                                current
                                  ? {
                                      ...current,
                                      facetValueIds: selected
                                        ? current.facetValueIds.filter((item) => item !== value.id)
                                        : [...current.facetValueIds, value.id],
                                    }
                                  : current,
                              )
                            }
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] transition',
                              selected
                                ? 'border-brand-300 bg-brand-50 text-brand-800'
                                : 'border-line bg-white text-ink-soft hover:border-line-strong',
                            )}
                          >
                            {selected ? <Icon name="check" size={11} /> : null}
                            {value.name}
                            <span className="text-[10px] text-faint">{value.productCount}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {tab === 'custom-fields' ? (
          <div className="space-y-4 p-5">
            <p className="text-[12px] text-muted">
              {t('Custom fields are saved together with the product. Public fields are exposed by the read API.')}
            </p>
            <CustomFieldInputs
              definitions={customFieldDefs}
              values={form.customFields}
              onChange={(key, value) =>
                patchForm({ customFields: { ...form.customFields, [key]: value } })
              }
            />
          </div>
        ) : null}

        {tab === 'translations' ? (
          <div className="space-y-4 p-5">
            <p className="text-[12px] text-muted">
              {t(
                'Translations override the base content. Fields without a translation fall back to {language}.',
                { language: defaultLanguage.toUpperCase() },
              )}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {translationLanguages.map((language) => (
                <button
                  key={language}
                  type="button"
                  onClick={() => setTranslationLanguage(language)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12px] transition',
                    translationLanguage === language
                      ? 'border-brand-300 bg-brand-50 font-medium text-brand-800'
                      : 'border-line bg-white text-ink-soft hover:border-line-strong',
                  )}
                >
                  {language.toUpperCase()}
                  {hasTranslation(language) ? (
                    <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
                  ) : null}
                </button>
              ))}
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <Field label={t('Name')}>
                <Input
                  value={translation.name}
                  onChange={(event) =>
                    setTranslation((current) => ({ ...current, name: event.target.value }))
                  }
                />
              </Field>
              <Field label={t('Slug')} hint={t('Leave empty to keep the base URL.')}>
                <Input
                  value={translation.slug}
                  onChange={(event) =>
                    setTranslation((current) => ({ ...current, slug: event.target.value }))
                  }
                />
              </Field>
            </div>
            <Field label={t('Description')}>
              <Textarea
                value={translation.description}
                onChange={(event) =>
                  setTranslation((current) => ({ ...current, description: event.target.value }))
                }
                className="min-h-[120px]"
              />
            </Field>
            <div className="flex justify-end gap-2">
              {hasTranslation(translationLanguage) ? (
                <Button variant="dangerGhost" loading={translationBusy} onClick={removeTranslation}>
                  {t('Remove translation')}
                </Button>
              ) : null}
              <Button variant="primary" loading={translationBusy} onClick={saveTranslation}>
                {t('Save translation')}
              </Button>
            </div>
          </div>
        ) : null}

      </Card>

      <div className="flex justify-end">
        <Button variant="primary" icon="check" loading={saving} onClick={save}>
          {t('Save changes')}
        </Button>
      </div>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={t('Delete this product?')}
        description={t(
          'This removes the product and all of its variants. Order history keeps its own snapshot.',
        )}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
              {t('Cancel')}
            </Button>
            <Button variant="danger" loading={deleting} onClick={remove}>
              {t('Delete product')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-soft">
          <span className="font-medium text-ink">{form.name}</span>{' '}
          {t('will be permanently removed from the catalog.')}
        </p>
      </Modal>
    </div>
  );
}

/* ------------------------------------------------------------------ list */

function ProductsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const detailId = searchParams.get('id');
  const { toast } = useToast();
  const { t } = useI18n();

  const [search, setSearch] = useState(searchParams.get('search') ?? '');
  const debouncedSearch = useDebounced(search, 300);
  const [collectionId, setCollectionId] = useState(searchParams.get('collection') ?? '');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProductListItem | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [toggling, setToggling] = useState<number | null>(null);

  useEffect(() => {
    setPage(1);
    setSelected([]);
  }, [debouncedSearch, collectionId, status, sort]);

  useEffect(() => {
    setSelected([]);
  }, [page]);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
    if (collectionId) params.set('collectionId', collectionId);
    if (status) params.set('enabled', status === 'enabled' ? 'true' : 'false');
    params.set('sort', sort);
    params.set('page', String(page));
    params.set('pageSize', '10');
    return params.toString();
  }, [debouncedSearch, collectionId, status, sort, page]);

  const { data, loading, error, refetch } = useApi<Paginated<ProductListItem>>(`/products?${query}`);
  const { data: collectionData } = useApi<{ items: Collection[] }>('/collections');
  const collections = collectionData?.items ?? [];
  const { data: facetData } = useApi<{ items: Facet[] }>('/facets');
  const facets = facetData?.items ?? [];

  const openDetail = (id: number) => router.push(`/products/?id=${id}`);
  const closeDetail = () => router.push('/products/');
  const clearFilters = () => {
    setSearch('');
    setCollectionId('');
    setStatus('');
    setSort('newest');
  };

  async function toggleStatus(product: ProductListItem) {
    setToggling(product.id);
    try {
      await api(`/products/${product.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !product.enabled }),
      });
      toast(
        product.enabled ? t('Product unpublished') : t('Product published'),
        'success',
        product.name,
      );
      refetch();
    } catch (cause) {
      toast(t('Could not update product'), 'error', (cause as Error).message);
    } finally {
      setToggling(null);
    }
  }

  async function bulk(action: 'enable' | 'disable' | 'delete') {
    if (selected.length === 0) return;
    if (action === 'delete') {
      setBulkDeleteOpen(true);
      return;
    }
    await runBulk(action);
  }

  async function runBulk(action: 'enable' | 'disable' | 'delete') {
    try {
      await api('/products/bulk', {
        method: 'POST',
        body: JSON.stringify({ ids: selected, action }),
      });
      toast(
        action === 'delete'
          ? t('{count} products deleted', { count: selected.length })
          : t('{count} products updated', { count: selected.length }),
        'success',
      );
      setBulkDeleteOpen(false);
      setSelected([]);
      refetch();
    } catch (cause) {
      toast(t('Bulk action failed'), 'error', (cause as Error).message);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api(`/products/${deleteTarget.id}`, { method: 'DELETE' });
      toast(t('Product deleted'), 'success', deleteTarget.name);
      setDeleteTarget(null);
      refetch();
    } catch (cause) {
      toast(t('Could not delete product'), 'error', (cause as Error).message);
    } finally {
      setDeleting(false);
    }
  }

  if (detailId) {
    return (
      <>
        <ProductDetailView
          id={Number(detailId)}
          collections={collections}
          facets={facets}
          onBack={closeDetail}
          onChanged={refetch}
        />
        <CreateProductDrawer
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          collections={collections}
          onCreated={(id) => {
            refetch();
            openDetail(id);
          }}
        />
      </>
    );
  }

  const items = data?.items ?? [];
  const allSelected = items.length > 0 && items.every((item) => selected.includes(item.id));

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Products')}
        description={t('Manage the catalog, variants, pricing and stock.')}
        meta={<Badge tone="gray">{t('{count} total', { count: data?.total ?? 0 })}</Badge>}
        actions={
          <Button variant="primary" icon="plus" onClick={() => setCreateOpen(true)}>
            {t('New product')}
          </Button>
        }
      />

      <Card>
        <div className="flex flex-col gap-2.5 border-b border-line p-3.5 lg:flex-row lg:items-center">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={t('Search name, slug or SKU…')}
            className="w-full lg:w-[300px]"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={collectionId}
              onChange={(event) => setCollectionId(event.target.value)}
              className="w-[168px]"
            >
              <option value="">{t('All collections')}</option>
              {collections.map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {`${'— '.repeat(collection.depth)}${collection.name}`}
                </option>
              ))}
            </Select>
            <Select value={status} onChange={(event) => setStatus(event.target.value)} className="w-[136px]">
              <option value="">{t('Any status')}</option>
              <option value="enabled">{t('Published')}</option>
              <option value="disabled">{t('Draft')}</option>
            </Select>
            <Select value={sort} onChange={(event) => setSort(event.target.value)} className="w-[168px]">
              <option value="newest">{t('Newest first')}</option>
              <option value="oldest">{t('Oldest first')}</option>
              <option value="name">{t('Name A–Z')}</option>
              <option value="name_desc">{t('Name Z–A')}</option>
              <option value="price_asc">{t('Price low–high')}</option>
              <option value="price_desc">{t('Price high–low')}</option>
              <option value="stock_asc">{t('Stock low–high')}</option>
            </Select>
            {search || collectionId || status ? (
              <Button variant="ghost" size="sm" icon="x" onClick={clearFilters}>
                {t('Clear')}
              </Button>
            ) : null}
          </div>
        </div>

        {selected.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-b border-brand-100 bg-brand-50/60 px-3.5 py-2.5">
            <span className="text-[12px] font-medium text-brand-800">
              {t('{count} selected', { count: selected.length })}
            </span>
            <div className="ml-auto flex items-center gap-1.5">
              <Button size="sm" variant="secondary" onClick={() => bulk('enable')}>
                {t('Publish')}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => bulk('disable')}>
                {t('Unpublish')}
              </Button>
              <Button size="sm" variant="dangerGhost" icon="trash" onClick={() => bulk('delete')}>
                {t('Delete')}
              </Button>
            </div>
          </div>
        ) : null}

        {error ? <ErrorState message={error} onRetry={refetch} /> : null}

        {loading && !data ? (
          <TableSkeleton rows={8} columns={6} />
        ) : !loading && items.length === 0 ? (
          <EmptyState
            icon="box"
            title={t('No products match these filters')}
            description={t('Try a different search term, or create a new product to get started.')}
            action={
              <div className="flex gap-2">
                <Button variant="secondary" onClick={clearFilters}>
                  {t('Clear filters')}
                </Button>
                <Button variant="primary" icon="plus" onClick={() => setCreateOpen(true)}>
                  {t('New product')}
                </Button>
              </div>
            }
          />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th className="w-10">
                    <Checkbox
                      checked={allSelected}
                      indeterminate={selected.length > 0 && !allSelected}
                      onChange={(checked) => setSelected(checked ? items.map((item) => item.id) : [])}
                    />
                  </Th>
                  <Th>{t('Product')}</Th>
                  <Th>{t('Collection')}</Th>
                  <Th align="right">{t('Price')}</Th>
                  <Th align="right">{t('Stock')}</Th>
                  <Th>{t('Status')}</Th>
                  <Th className="w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((product) => (
                  <tr
                    key={product.id}
                    className="group cursor-pointer transition hover:bg-canvas/60"
                    onClick={() => openDetail(product.id)}
                  >
                    <Td>
                      <span onClick={(event) => event.stopPropagation()}>
                        <Checkbox
                          checked={selected.includes(product.id)}
                          onChange={(checked) =>
                            setSelected((current) =>
                              checked ? [...current, product.id] : current.filter((id) => id !== product.id),
                            )
                          }
                        />
                      </span>
                    </Td>
                    <Td>
                      <div className="flex items-center gap-2.5">
                        {productThumb(product)}
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink group-hover:text-brand-700">
                            {product.name}
                          </p>
                          <p className="text-[11px] text-faint">
                            {product.variantCount === 1
                              ? t('1 variant')
                              : t('{count} variants', { count: product.variantCount })}{' '}
                            · /{product.slug}
                          </p>
                        </div>
                      </div>
                    </Td>
                    <Td>
                      {(product.collectionNames ?? []).length === 0 ? (
                        <span className="text-[12px] text-ink-soft">—</span>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1">
                          {(product.collectionNames ?? []).map((name) => (
                            <Badge key={name} tone="gray">
                              {name}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </Td>
                    <Td align="right" className="tabular-nums">
                      {product.minPrice === product.maxPrice
                        ? money(product.minPrice)
                        : `${money(product.minPrice)} – ${money(product.maxPrice)}`}
                    </Td>
                    <Td align="right">
                      <Badge tone={product.stock === 0 ? 'red' : product.stock <= 8 ? 'amber' : 'gray'}>
                        {product.stock}
                      </Badge>
                    </Td>
                    <Td>
                      <span onClick={(event) => event.stopPropagation()} className="inline-flex items-center gap-2">
                        <Switch
                          checked={product.enabled}
                          disabled={toggling === product.id}
                          onChange={() => toggleStatus(product)}
                          label={t('Toggle {name}', { name: product.name })}
                        />
                        <span className="hidden text-[11.5px] text-muted xl:inline">
                          {product.enabled ? t('Published') : t('Draft')}
                        </span>
                      </span>
                    </Td>
                    <Td>
                      <span onClick={(event) => event.stopPropagation()}>
                        <Button
                          size="sm"
                          variant="ghost"
                          icon="trash"
                          className="opacity-0 transition group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600"
                          onClick={() => setDeleteTarget(product)}
                        >
                          <span className="sr-only">{t('Delete')}</span>
                        </Button>
                      </span>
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

      <CreateProductDrawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        collections={collections}
        onCreated={(id) => {
          refetch();
          openDetail(id);
        }}
      />

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={t('Delete product')}
        description={t('This action cannot be undone.')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              {t('Cancel')}
            </Button>
            <Button variant="danger" loading={deleting} onClick={confirmDelete}>
              {t('Delete')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-soft">
          {t('Remove')} <span className="font-medium text-ink">{deleteTarget?.name}</span>{' '}
          {t('and all of its variants from the catalog?')}
        </p>
      </Modal>

      <Modal
        open={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        title={t('Delete selected products')}
        description={t('This action cannot be undone.')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setBulkDeleteOpen(false)}>
              {t('Cancel')}
            </Button>
            <Button variant="danger" loading={deleting} onClick={() => void runBulk('delete')}>
              {t('Delete')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-soft">
          {t('Permanently delete the {count} selected products and all of their variants?', {
            count: selected.length,
          })}
        </p>
      </Modal>
    </div>
  );
}

export default function ProductsPage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="skeleton h-64 w-full" />}>
        <ProductsContent />
      </Suspense>
    </AppShell>
  );
}
