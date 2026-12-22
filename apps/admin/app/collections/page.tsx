'use client';

import { useEffect, useMemo, useState } from 'react';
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
  Select,
  Table,
  TableSkeleton,
  Td,
  Textarea,
  Th,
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
  const [parentId, setParentId] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [translationLanguage, setTranslationLanguage] = useState('zh');
  const [translation, setTranslation] = useState({ name: '', description: '', slug: '' });
  const [translationBusy, setTranslationBusy] = useState(false);

  const translationLanguages = ['zh', 'de', 'fr'];
  const hasTranslation = (language: string) =>
    Boolean(editing?.translations?.some((item) => item.language === language));

  useEffect(() => {
    const existing = editing?.translations?.find((item) => item.language === translationLanguage);
    setTranslation({
      name: existing?.name ?? '',
      description: existing?.description ?? '',
      slug: existing?.slug ?? '',
    });
  }, [editing, translationLanguage]);

  const items = useMemo(() => data?.items ?? [], [data]);

  /** Ids that cannot be picked as the parent of `id` (itself and everything below it). */
  const blockedParents = useMemo(() => {
    const blocked = new Set<number>();
    if (!editing) return blocked;
    blocked.add(editing.id);
    let changed = true;
    while (changed) {
      changed = false;
      for (const item of items) {
        if (item.parentId !== null && blocked.has(item.parentId) && !blocked.has(item.id)) {
          blocked.add(item.id);
          changed = true;
        }
      }
    }
    return blocked;
  }, [editing, items]);

  const descendantCount = useMemo(() => {
    const counts = new Map<number, number>();
    for (const item of items) {
      if (item.parentId !== null) {
        counts.set(item.parentId, (counts.get(item.parentId) ?? 0) + 1);
      }
    }
    return counts;
  }, [items]);

  function parentNames(collection: Collection): string[] {
    const names: string[] = [];
    const seen = new Set<number>();
    let current = items.find((item) => item.id === collection.parentId);
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      names.unshift(current.name);
      current = items.find((item) => item.id === current!.parentId);
    }
    return names;
  }

  function openCreate(parent?: Collection) {
    setName('');
    setDescription('');
    setParentId(parent ? String(parent.id) : '');
    setFormError(null);
    setCreateOpen(true);
  }

  function openEdit(collection: Collection) {
    setName(collection.name);
    setDescription(collection.description);
    setParentId(collection.parentId === null ? '' : String(collection.parentId));
    setFormError(null);
    setEditing(collection);
  }

  function closeForm() {
    setCreateOpen(false);
    setEditing(null);
  }

  async function submit() {
    setBusy(true);
    setFormError(null);
    const payload = {
      name,
      description,
      parentId: parentId ? Number(parentId) : null,
    };
    try {
      if (editing) {
        await api(`/collections/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        toast(t('Collection updated'), 'success', name);
      } else {
        await api('/collections', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast(t('Collection created'), 'success', name);
      }
      closeForm();
      refetch();
    } catch (cause) {
      setFormError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveTranslation() {
    if (!editing) return;
    if (!translation.name.trim()) {
      setFormError(t('Translated name is required'));
      return;
    }
    setTranslationBusy(true);
    setFormError(null);
    try {
      await api(`/collections/${editing.id}/translations/${translationLanguage}`, {
        method: 'PUT',
        body: JSON.stringify(translation),
      });
      setEditing((current) =>
        current
          ? {
              ...current,
              translations: [
                ...(current.translations ?? []).filter(
                  (item) => item.language !== translationLanguage,
                ),
                { language: translationLanguage, ...translation },
              ],
            }
          : current,
      );
      toast(t('Translation saved'), 'success', translationLanguage.toUpperCase());
      refetch();
    } catch (cause) {
      setFormError((cause as Error).message);
    } finally {
      setTranslationBusy(false);
    }
  }

  async function removeTranslation() {
    if (!editing) return;
    setTranslationBusy(true);
    try {
      await api(`/collections/${editing.id}/translations/${translationLanguage}`, {
        method: 'DELETE',
      });
      setEditing((current) =>
        current
          ? {
              ...current,
              translations: (current.translations ?? []).filter(
                (item) => item.language !== translationLanguage,
              ),
            }
          : current,
      );
      setTranslation({ name: '', description: '', slug: '' });
      toast(t('Translation removed'), 'success', translationLanguage.toUpperCase());
      refetch();
    } catch (cause) {
      setFormError((cause as Error).message);
    } finally {
      setTranslationBusy(false);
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

  return (
    <AppShell>
      <div className="space-y-4">
        <PageHeader
          title={t('Collections')}
          description={t('Collections can be nested to build a multi-level catalog.')}
          meta={<Badge tone="gray">{t('{count} collections', { count: items.length })}</Badge>}
          actions={
            <Button variant="primary" icon="plus" onClick={() => openCreate()}>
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
          <Card className="overflow-hidden">
            <TableSkeleton rows={5} columns={4} />
          </Card>
        ) : items.length === 0 ? (
          <Card>
            <EmptyState
              icon="folder"
              title={t('No collections yet')}
              description={t(
                'Collections let you group products for the storefront and for internal reporting.',
              )}
              action={
                <Button variant="primary" icon="plus" onClick={() => openCreate()}>
                  {t('New collection')}
                </Button>
              }
            />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <Table>
              <thead>
                <tr>
                  <Th>{t('Collection')}</Th>
                  <Th>{t('Slug')}</Th>
                  <Th align="right">{t('Products')}</Th>
                  <Th align="right">{t('Sub-collections')}</Th>
                  <Th align="right">{t('Actions')}</Th>
                </tr>
              </thead>
              <tbody>
                {items.map((collection) => {
                  const children = descendantCount.get(collection.id) ?? 0;
                  const parents = parentNames(collection);
                  return (
                    <tr
                      key={collection.id}
                      className="group border-b border-line last:border-0 hover:bg-elevated/60"
                    >
                      <Td>
                        <div
                          className="flex items-start gap-2"
                          style={{ paddingLeft: collection.depth * 20 }}
                        >
                          {collection.depth > 0 ? (
                            <span aria-hidden className="mt-0.5 text-[12px] text-faint">
                              ↳
                            </span>
                          ) : null}
                          <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                            <Icon name="folder" size={14} />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-[13px] font-medium text-ink">
                                {collection.name}
                              </span>
                              {collection.depth > 0 ? (
                                <Badge tone="gray">{t('Nested')}</Badge>
                              ) : null}
                            </div>
                            {parents.length > 0 ? (
                              <p className="mt-0.5 truncate font-mono text-[11px] text-faint">
                                {parents.join(' / ')}
                              </p>
                            ) : null}
                            <p className="mt-0.5 line-clamp-1 text-[11.5px] text-muted">
                              {collection.description || t('No description')}
                            </p>
                          </div>
                        </div>
                      </Td>
                      <Td>
                        <span className="font-mono text-[11.5px] text-faint">/{collection.slug}</span>
                      </Td>
                      <Td align="right">
                        <a
                          href={`/products/?collection=${collection.id}`}
                          className="text-[12px] font-medium text-brand-700 hover:underline"
                        >
                          {collection.productCount}
                        </a>
                      </Td>
                      <Td align="right">
                        <span className="text-[12px] text-ink-soft">{children}</span>
                      </Td>
                      <Td align="right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            icon="plus"
                            onClick={() => openCreate(collection)}
                          >
                            <span className="sr-only">{t('Add sub-collection')}</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon="edit"
                            onClick={() => openEdit(collection)}
                          >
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
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </Card>
        )}
      </div>

      <Modal
        open={createOpen || Boolean(editing)}
        onClose={closeForm}
        title={editing ? t('Edit collection') : t('New collection')}
        description={t('Collections are a lightweight way to organise the catalog.')}
        footer={
          <>
            <Button variant="ghost" onClick={closeForm}>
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
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">
              {formError}
            </div>
          ) : null}
          <Field label={t('Name')}>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('e.g. Travel Gear')}
            />
          </Field>
          <Field
            label={t('Parent collection')}
            hint={t('Leave empty to keep this collection at the top level.')}
          >
            <Select value={parentId} onChange={(event) => setParentId(event.target.value)}>
              <option value="">{t('Top level')}</option>
              {items
                .filter((item) => !blockedParents.has(item.id))
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {`${'— '.repeat(item.depth)}${item.path}`}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label={t('Description')}>
            <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
          </Field>

          {editing ? (
            <div className="space-y-3 rounded-xl border border-line bg-canvas/40 p-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[12px] font-medium text-ink-soft">{t('Translations')}</p>
                <Select
                  value={translationLanguage}
                  onChange={(event) => setTranslationLanguage(event.target.value)}
                  className="max-w-[130px]"
                >
                  {translationLanguages.map((language) => (
                    <option key={language} value={language}>
                      {language.toUpperCase()}
                    </option>
                  ))}
                </Select>
              </div>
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
              <Field label={t('Description')}>
                <Textarea
                  value={translation.description}
                  onChange={(event) =>
                    setTranslation((current) => ({ ...current, description: event.target.value }))
                  }
                />
              </Field>
              <div className="flex justify-end gap-2">
                {hasTranslation(translationLanguage) ? (
                  <Button
                    size="sm"
                    variant="dangerGhost"
                    loading={translationBusy}
                    onClick={removeTranslation}
                  >
                    {t('Remove translation')}
                  </Button>
                ) : null}
                <Button size="sm" variant="primary" loading={translationBusy} onClick={saveTranslation}>
                  {t('Save translation')}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={t('Delete collection')}
        description={t(
          'Products stay in the catalog, and sub-collections move up one level.',
        )}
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
