'use client';

import { useEffect, useState } from 'react';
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
  Table,
  TableSkeleton,
  Td,
  Textarea,
  Th,
  Drawer,
} from '@/components/ui';
import { api, useApi } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useToast } from '@/lib/toast';
import type { Facet } from '@/lib/types';

interface FacetFormValue {
  id?: number;
  name: string;
  code: string;
}

export default function FacetsPage() {
  const { data, loading, error, refetch } = useApi<{ items: Facet[] }>('/facets');
  const { toast } = useToast();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Facet | null>(null);
  const [deleting, setDeleting] = useState<Facet | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [values, setValues] = useState<FacetFormValue[]>([{ name: '', code: '' }]);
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

  function openCreate() {
    setEditing(null);
    setName('');
    setCode('');
    setDescription('');
    setValues([{ name: '', code: '' }]);
    setFormError(null);
    setOpen(true);
  }

  function openEdit(facet: Facet) {
    setEditing(facet);
    setName(facet.name);
    setCode(facet.code);
    setDescription(facet.description);
    setValues(facet.values.map((value) => ({ id: value.id, name: value.name, code: value.code })));
    setFormError(null);
    setOpen(true);
  }

  async function submit() {
    if (!name.trim()) {
      setFormError(t('Facet name is required'));
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const payload = {
        name: name.trim(),
        code: code.trim() || undefined,
        description,
        values: values
          .filter((value) => value.name.trim())
          .map((value) => ({ id: value.id, name: value.name.trim(), code: value.code.trim() || undefined })),
      };
      if (editing) {
        await api(`/facets/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        toast(t('Facet updated'), 'success', name);
      } else {
        await api('/facets', { method: 'POST', body: JSON.stringify(payload) });
        toast(t('Facet created'), 'success', name);
      }
      setOpen(false);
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
      await api(`/facets/${editing.id}/translations/${translationLanguage}`, {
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
      await api(`/facets/${editing.id}/translations/${translationLanguage}`, { method: 'DELETE' });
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
      await api(`/facets/${deleting.id}`, { method: 'DELETE' });
      toast(t('Facet deleted'), 'success', deleting.name);
      setDeleting(null);
      refetch();
    } catch (cause) {
      toast(t('Could not delete facet'), 'error', (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const items = data?.items ?? [];

  return (
    <AppShell>
      <div className="space-y-4">
        <PageHeader
          title={t('Facets')}
          description={t('Attributes used to filter the catalog, like brand, material or colour.')}
          meta={<Badge tone="gray">{t('{count} facets', { count: items.length })}</Badge>}
          actions={
            <Button variant="primary" icon="plus" onClick={openCreate}>
              {t('New facet')}
            </Button>
          }
        />

        {error ? (
          <Card>
            <ErrorState message={error} onRetry={refetch} />
          </Card>
        ) : null}

        <Card>
          {loading && !data ? (
            <TableSkeleton rows={4} columns={5} />
          ) : items.length === 0 ? (
            <EmptyState
              icon="tag"
              title={t('No facets yet')}
              description={t(
                'Facets let you tag products with reusable attributes for filtering and segmentation.',
              )}
              action={
                <Button variant="primary" icon="plus" onClick={openCreate}>
                  {t('New facet')}
                </Button>
              }
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{t('Facet')}</Th>
                  <Th>{t('Values')}</Th>
                  <Th align="right">{t('Products')}</Th>
                  <Th align="right">{t('Actions')}</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((facet) => (
                  <tr key={facet.id} className="transition hover:bg-canvas/60">
                    <Td>
                      <p className="font-medium text-ink">{facet.name}</p>
                      <p className="font-mono text-[10.5px] text-faint">{facet.code}</p>
                      {facet.description ? (
                        <p className="mt-0.5 max-w-md text-[11.5px] text-muted">{facet.description}</p>
                      ) : null}
                    </Td>
                    <Td>
                      <div className="flex max-w-md flex-wrap gap-1">
                        {facet.values.slice(0, 6).map((value) => (
                          <span
                            key={value.id}
                            className="inline-flex items-center gap-1 rounded-full border border-line bg-elevated px-2 py-0.5 text-[11px] text-ink-soft"
                          >
                            {value.name}
                            <span className="text-[9.5px] text-faint">{value.productCount}</span>
                          </span>
                        ))}
                        {facet.values.length > 6 ? (
                          <span className="text-[11px] text-muted">+{facet.values.length - 6}</span>
                        ) : null}
                        {facet.values.length === 0 ? <span className="text-[11.5px] text-muted">—</span> : null}
                      </div>
                    </Td>
                    <Td align="right" className="tabular-nums">
                      {facet.productCount}
                    </Td>
                    <Td align="right">
                      <div className="flex items-center justify-end gap-1">
                        <Button size="sm" variant="ghost" icon="edit" onClick={() => openEdit(facet)}>
                          <span className="sr-only">{t('Edit')}</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          icon="trash"
                          className="text-rose-600 hover:bg-rose-50"
                          onClick={() => setDeleting(facet)}
                        >
                          <span className="sr-only">{t('Delete')}</span>
                        </Button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? t('Edit facet') : t('New facet')}
        description={t('Values are reusable across every product in the channel.')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {t('Cancel')}
            </Button>
            <Button variant="primary" loading={busy} onClick={submit}>
              {editing ? t('Save changes') : t('Create facet')}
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
              placeholder={t('e.g. Material')}
            />
          </Field>
          <Field label={t('Code')} hint={t('Leave blank to derive it from the name.')}>
            <Input value={code} onChange={(event) => setCode(event.target.value)} placeholder="material" />
          </Field>
          <Field label={t('Description')}>
            <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
          </Field>

          {editing ? (
            <div className="space-y-3 rounded-xl border border-line bg-canvas/40 p-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[12px] font-medium text-ink-soft">{t('Translations')}</p>
                <select
                  value={translationLanguage}
                  onChange={(event) => setTranslationLanguage(event.target.value)}
                  className="h-8 rounded-lg border border-line bg-white px-2 text-[12px] text-ink focus:border-brand-300 focus:outline-none"
                >
                  {translationLanguages.map((language) => (
                    <option key={language} value={language}>
                      {language.toUpperCase()}
                    </option>
                  ))}
                </select>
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

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[12px] font-medium text-ink-soft">{t('Values')}</p>
              <Button
                size="sm"
                icon="plus"
                onClick={() => setValues((current) => [...current, { name: '', code: '' }])}
              >
                {t('Add value')}
              </Button>
            </div>
            <div className="space-y-2">
              {values.map((value, index) => (
                <div key={value.id ?? index} className="flex items-center gap-2">
                  <Input
                    value={value.name}
                    placeholder={t('Value name')}
                    onChange={(event) =>
                      setValues((current) =>
                        current.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, name: event.target.value } : item,
                        ),
                      )
                    }
                  />
                  <Input
                    value={value.code}
                    placeholder="code"
                    className="max-w-[150px] font-mono text-[12px]"
                    onChange={(event) =>
                      setValues((current) =>
                        current.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, code: event.target.value } : item,
                        ),
                      )
                    }
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="x"
                    className="text-rose-600 hover:bg-rose-50"
                    onClick={() => setValues((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                  >
                    <span className="sr-only">{t('Remove value')}</span>
                  </Button>
                </div>
              ))}
              {values.length === 0 ? (
                <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-[11.5px] text-muted">
                  {t('No values yet — add at least one to tag products.')}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </Drawer>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={t('Delete facet')}
        description={t('Products keep their data, but lose these facet assignments.')}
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
          {t('Remove {name} and its {count} values?', {
            name: deleting?.name ?? '',
            count: deleting?.values.length ?? 0,
          })}
        </p>
      </Modal>
    </AppShell>
  );
}
