'use client';

import { useState } from 'react';
import { AppShell } from '@/components/shell';
import { Icon } from '@/components/icons';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Skeleton,
  Textarea,
} from '@/components/ui';
import { api, useApi } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useToast } from '@/lib/toast';
import type { Collection } from '@/lib/types';

export default function CollectionsPage() {
  const { data, loading, error, refetch } = useApi<{ items: Collection[] }>('/collections');
  const { toast } = useToast();
  const { t } = useI18n();
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<Collection | null>(null);
  const [deleting, setDeleting] = useState<Collection | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  function openCreate() {
    setName('');
    setDescription('');
    setFormError(null);
    setCreateOpen(true);
  }

  function openEdit(collection: Collection) {
    setName(collection.name);
    setDescription(collection.description);
    setFormError(null);
    setEditing(collection);
  }

  async function submit() {
    setBusy(true);
    setFormError(null);
    try {
      if (editing) {
        await api(`/collections/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name, description }),
        });
        toast(t('Collection updated'), 'success', name);
        setEditing(null);
      } else {
        await api('/collections', {
          method: 'POST',
          body: JSON.stringify({ name, description }),
        });
        toast(t('Collection created'), 'success', name);
        setCreateOpen(false);
      }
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
      await api(`/collections/${deleting.id}`, { method: 'DELETE' });
      toast(t('Collection deleted'), 'success', deleting.name);
      setDeleting(null);
      refetch();
    } catch (cause) {
      toast(t('Could not delete collection'), 'error', (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const items = data?.items ?? [];

  return (
    <AppShell>
      <div className="space-y-4">
        <PageHeader
          title={t('Collections')}
          description={t('Group products into merchandising collections.')}
          meta={<Badge tone="gray">{t('{count} collections', { count: items.length })}</Badge>}
          actions={
            <Button variant="primary" icon="plus" onClick={openCreate}>
              {t('New collection')}
            </Button>
          }
        />

        {error ? (
          <Card>
            <ErrorState message={error} onRetry={refetch} />
          </Card>
        ) : null}

        {loading && !data ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((item) => (
              <Card key={item} className="space-y-3 p-5">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-2/3" />
              </Card>
            ))}
          </div>
        ) : items.length === 0 ? (
          <Card>
            <EmptyState
              icon="folder"
              title={t('No collections yet')}
              description={t(
                'Collections let you group products for the storefront and for internal reporting.',
              )}
              action={
                <Button variant="primary" icon="plus" onClick={openCreate}>
                  {t('New collection')}
                </Button>
              }
            />
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((collection) => (
              <Card key={collection.id} className="group flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                    <Icon name="folder" size={16} />
                  </span>
                  <div className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
                    <Button size="sm" variant="ghost" icon="edit" onClick={() => openEdit(collection)}>
                      <span className="sr-only">{t('Edit')}</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="trash"
                      className="text-rose-600 hover:bg-rose-50"
                      onClick={() => setDeleting(collection)}
                    >
                      <span className="sr-only">{t('Delete')}</span>
                    </Button>
                  </div>
                </div>
                <h2 className="mt-3 text-[14px] font-semibold text-ink">{collection.name}</h2>
                <p className="mt-0.5 font-mono text-[11px] text-faint">/{collection.slug}</p>
                <p className="mt-2 line-clamp-2 flex-1 text-[12px] leading-5 text-muted">
                  {collection.description || t('No description')}
                </p>
                <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                  <Badge tone="gray">
                    {t('{count} products', { count: collection.productCount })}
                  </Badge>
                  <a
                    href={`/products/?collection=${collection.id}`}
                    className="inline-flex items-center gap-1 text-[11.5px] font-medium text-brand-700 hover:underline"
                  >
                    {t('View products')}
                    <Icon name="arrowRight" size={12} />
                  </a>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={createOpen || Boolean(editing)}
        onClose={() => {
          setCreateOpen(false);
          setEditing(null);
        }}
        title={editing ? t('Edit collection') : t('New collection')}
        description={t('Collections are a lightweight way to organise the catalog.')}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setCreateOpen(false);
                setEditing(null);
              }}
            >
              {t('Cancel')}
            </Button>
            <Button variant="primary" loading={busy} onClick={submit}>
              {editing ? t('Save changes') : t('Create collection')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {formError ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{formError}</div>
          ) : null}
          <Field label={t('Name')}>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('e.g. Travel Gear')}
            />
          </Field>
          <Field label={t('Description')}>
            <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={t('Delete collection')}
        description={t('Products in this collection will remain, but lose their collection assignment.')}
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
          {t('Remove {name}?', { name: deleting?.name ?? '' })}
        </p>
      </Modal>
    </AppShell>
  );
}
