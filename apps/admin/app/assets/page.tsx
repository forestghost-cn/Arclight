'use client';

import { useState } from 'react';
import { AppShell } from '@/components/shell';
import { Icon } from '@/components/icons';
import {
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
  Skeleton,
} from '@/components/ui';
import { api, useApi, useDebounced } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useToast } from '@/lib/toast';
import type { AssetItem, Paginated } from '@/lib/types';

function bytes(size: number | null): string {
  if (!size) return '—';
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export default function AssetsPage() {
  const { toast } = useToast();
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search, 300);
  const [page, setPage] = useState(1);
  const query = new URLSearchParams();
  if (debouncedSearch.trim()) query.set('search', debouncedSearch.trim());
  query.set('page', String(page));
  query.set('pageSize', '12');

  const { data, loading, error, refetch } = useApi<Paginated<AssetItem>>(`/assets?${query.toString()}`);
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<AssetItem | null>(null);
  const [deleting, setDeleting] = useState<AssetItem | null>(null);
  const [name, setName] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  function openAdd() {
    setName('');
    setSourceUrl('');
    setFormError(null);
    setAddOpen(true);
  }

  function openEdit(asset: AssetItem) {
    setEditing(asset);
    setName(asset.name);
    setSourceUrl(asset.sourceUrl);
    setFormError(null);
  }

  async function create() {
    if (!name.trim() || !sourceUrl.trim()) {
      setFormError(t('A name and image URL are required'));
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await api('/assets', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), sourceUrl: sourceUrl.trim() }),
      });
      toast(t('Asset added'), 'success', name);
      setAddOpen(false);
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
      await api(`/assets/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim(), sourceUrl: sourceUrl.trim() }),
      });
      toast(t('Asset updated'), 'success', name);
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
      await api(`/assets/${deleting.id}`, { method: 'DELETE' });
      toast(t('Asset deleted'), 'success', deleting.name);
      setDeleting(null);
      refetch();
    } catch (cause) {
      toast(t('Could not delete asset'), 'error', (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast(t('URL copied'), 'success');
    } catch {
      toast(t('Copy failed'), 'error', t('Your browser blocked clipboard access.'));
    }
  }

  const items = data?.items ?? [];

  return (
    <AppShell>
      <div className="space-y-4">
        <PageHeader
          title={t('Assets')}
          description={t('Image library referenced by products and marketing content.')}
          meta={<Badge tone="gray">{t('{count} assets', { count: data?.total ?? 0 })}</Badge>}
          actions={
            <Button variant="primary" icon="plus" onClick={openAdd}>
              {t('Add asset')}
            </Button>
          }
        />

        <Card>
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-3.5">
            <SearchInput
              value={search}
              onChange={(value) => {
                setSearch(value);
                setPage(1);
              }}
              placeholder={t('Search name or URL…')}
              className="w-full sm:w-[320px]"
            />
            <p className="ml-auto text-[11.5px] text-muted">{t('Files are stored as remote URLs')}</p>
          </div>

          {error ? <ErrorState message={error} onRetry={refetch} /> : null}

          {loading && !data ? (
            <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {[0, 1, 2, 3, 4, 5, 6, 7].map((item) => (
                <div key={item} className="space-y-2">
                  <Skeleton className="aspect-square w-full" />
                  <Skeleton className="h-3 w-2/3" />
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon="image"
              title={t('No assets found')}
              description={t('Add an image URL to build a reusable media library.')}
              action={
                <Button variant="primary" icon="plus" onClick={openAdd}>
                  {t('Add asset')}
                </Button>
              }
            />
          ) : (
            <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {items.map((asset) => (
                <div key={asset.id} className="group overflow-hidden rounded-xl border border-line bg-white">
                  <div className="relative aspect-square bg-elevated">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={asset.previewUrl}
                      alt={asset.name}
                      loading="lazy"
                      className="size-full object-cover transition duration-300 group-hover:scale-[1.02]"
                    />
                    <div className="absolute inset-x-0 top-0 flex justify-end gap-1 bg-gradient-to-b from-ink/35 to-transparent p-2 opacity-0 transition group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => copy(asset.sourceUrl)}
                        className="rounded-md bg-white/95 p-1.5 text-ink-soft shadow-sm transition hover:text-brand-700"
                        aria-label={t('Copy URL')}
                      >
                        <Icon name="download" size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(asset)}
                        className="rounded-md bg-white/95 p-1.5 text-ink-soft shadow-sm transition hover:text-brand-700"
                        aria-label={t('Edit asset')}
                      >
                        <Icon name="edit" size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleting(asset)}
                        className="rounded-md bg-white/95 p-1.5 text-rose-600 shadow-sm transition hover:bg-rose-50"
                        aria-label={t('Delete asset')}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </div>
                    {asset.usageCount > 0 ? (
                      <span className="absolute bottom-2 left-2">
                        <Badge tone="green">{t('Used by {count}', { count: asset.usageCount })}</Badge>
                      </span>
                    ) : null}
                  </div>
                  <div className="p-3">
                    <p className="truncate text-[12.5px] font-medium text-ink">{asset.name}</p>
                    <div className="mt-1 flex items-center justify-between text-[10.5px] text-faint">
                      <span>
                        {asset.width && asset.height ? `${asset.width} × ${asset.height}` : asset.mimeType}
                      </span>
                      <span>{bytes(asset.fileSize)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {data && data.total > data.pageSize ? (
            <Pagination
              page={data.page}
              pageCount={data.pageCount}
              total={data.total}
              pageSize={data.pageSize}
              onPage={setPage}
            />
          ) : null}
        </Card>
      </div>

      <Drawer
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={t('Add asset')}
        description={t('Point at an image that is already hosted somewhere public.')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              {t('Cancel')}
            </Button>
            <Button variant="primary" loading={busy} onClick={create}>
              {t('Add asset')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {formError ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">
              {formError}
            </div>
          ) : null}
          <Field label={t('Name')}>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('Campaign hero')}
            />
          </Field>
          <Field label={t('Image URL')}>
            <Input
              value={sourceUrl}
              onChange={(event) => setSourceUrl(event.target.value)}
              placeholder="https://…"
            />
          </Field>
          {sourceUrl ? (
            <div className="overflow-hidden rounded-xl border border-line bg-elevated">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={sourceUrl} alt={t('Preview')} className="aspect-video w-full object-cover" />
            </div>
          ) : null}
          <p className="rounded-lg border border-line bg-canvas/60 px-3 py-2.5 text-[11.5px] leading-5 text-muted">
            {t(
              'The cloud runtime has no persistent disk, so assets are referenced by URL. Uploads would need an object storage bucket.',
            )}
          </p>
        </div>
      </Drawer>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={t('Edit asset')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              {t('Cancel')}
            </Button>
            <Button variant="primary" loading={busy} onClick={saveEdit}>
              {t('Save changes')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {formError ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">
              {formError}
            </div>
          ) : null}
          <Field label={t('Name')}>
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label={t('Image URL')}>
            <Input value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={t('Delete asset')}
        description={t('Assets used by a product cannot be removed.')}
        size="sm"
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
          {t('Remove {name} from the library?', { name: deleting?.name ?? '' })}
        </p>
      </Modal>
    </AppShell>
  );
}
