'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/shell';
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
  SearchInput,
  Select,
  Switch,
} from '@/components/ui';
import { Icon } from '@/components/icons';
import { api, useApi } from '@/lib/api';
import { useToast } from '@/lib/toast';
import { cn, formatDate, formatDateTime, type Tone } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { Plugin } from '@/lib/types';

const CATEGORY_TONE: Record<string, Tone> = {
  payment: 'teal',
  operations: 'blue',
  marketing: 'violet',
  analytics: 'indigo',
};

interface ExportFile {
  id: number;
  name: string;
  rowCount: number;
  createdBy: string | null;
  createdAt: string | null;
}

interface ExportJob {
  id: string;
  status: 'pending' | 'running' | 'done' | 'failed';
  attempts: number;
  lastError: string | null;
  createdAt: string | null;
  finishedAt: string | null;
}

type Filter = 'all' | 'installed' | 'available';

function PluginConfigForm({ plugin }: { plugin: Plugin }) {
  const { t } = useI18n();
  const { toast } = useToast();
  const { data, refetch } = useApi<{
    schema: Plugin['configSchema'];
    values: Record<string, string>;
  }>(`/plugins/${plugin.key}/config`);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!data) return;
    const next: Record<string, string> = {};
    for (const field of data.schema) {
      next[field.key] = data.values[field.key] ?? field.defaultValue ?? '';
    }
    setValues(next);
  }, [data]);

  async function save() {
    setBusy(true);
    try {
      await api(`/plugins/${plugin.key}/config`, {
        method: 'PUT',
        body: JSON.stringify({ values }),
      });
      toast(t('Plugin configuration saved'), 'success', t(plugin.name));
      refetch();
    } catch (cause) {
      toast(t('Could not save the configuration'), 'error', (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const schema = data?.schema ?? plugin.configSchema;
  if (schema.length === 0) return null;

  return (
    <div className="space-y-3 rounded-lg border border-line p-3">
      <p className="text-[12px] font-medium text-ink-soft">{t('Configuration')}</p>
      {schema.map((field) => (
        <Field key={field.key} label={t(field.label)} hint={field.hint ? t(field.hint) : undefined}>
          {field.type === 'boolean' ? (
            <Select
              value={values[field.key] ?? 'false'}
              onChange={(event) =>
                setValues((current) => ({ ...current, [field.key]: event.target.value }))
              }
            >
              <option value="true">{t('Enabled')}</option>
              <option value="false">{t('Disabled')}</option>
            </Select>
          ) : field.type === 'select' ? (
            <Select
              value={values[field.key] ?? ''}
              onChange={(event) =>
                setValues((current) => ({ ...current, [field.key]: event.target.value }))
              }
            >
              {(field.options ?? []).map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
          ) : (
            <Input
              type={field.type === 'number' ? 'number' : 'text'}
              value={values[field.key] ?? ''}
              onChange={(event) =>
                setValues((current) => ({ ...current, [field.key]: event.target.value }))
              }
            />
          )}
        </Field>
      ))}
      <Button size="sm" variant="primary" loading={busy} onClick={save}>
        {t('Save configuration')}
      </Button>
    </div>
  );
}

export default function PluginsPage() {
  const { t } = useI18n();
  const { toast } = useToast();
  const { data, loading, error, refetch } = useApi<{
    items: Plugin[];
    counts: { total: number; installed: number; enabled: number; available: number };
  }>('/plugins');

  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Plugin | null>(null);
  const [detail, setDetail] = useState<Plugin | null>(null);
  const [exporting, setExporting] = useState(false);

  const items = data?.items ?? [];
  const counts = data?.counts;
  const csvEnabled = items.some((plugin) => plugin.key === 'csv-export' && plugin.enabled);
  const { data: exports, refetch: refetchExports } = useApi<{
    items: ExportFile[];
    jobs: ExportJob[];
  }>(csvEnabled ? '/plugins/csv-export/jobs' : null);

  async function generateExport() {
    setExporting(true);
    try {
      await api('/plugins/csv-export/jobs', { method: 'POST' });
      toast(t('Export queued'), 'success', t('It appears here once the job finishes.'));
      refetchExports();
    } catch (cause) {
      toast(t('Could not start the export'), 'error', (cause as Error).message);
    } finally {
      setExporting(false);
    }
  }
  const needle = query.trim().toLowerCase();
  const visible = items.filter((plugin) => {
    if (filter === 'installed' && !plugin.installed) return false;
    if (filter === 'available' && plugin.installed) return false;
    if (!needle) return true;
    return `${plugin.name} ${plugin.key} ${plugin.description}`.toLowerCase().includes(needle);
  });

  async function install(plugin: Plugin) {
    setBusyKey(plugin.key);
    try {
      await api(`/plugins/${plugin.key}/install`, { method: 'POST' });
      toast(t('Plugin installed'), 'success', t(plugin.name));
      refetch();
    } catch (cause) {
      toast(t('Could not update the plugin'), 'error', (cause as Error).message);
    } finally {
      setBusyKey(null);
    }
  }

  async function uninstall() {
    if (!confirming) return;
    setBusyKey(confirming.key);
    try {
      await api(`/plugins/${confirming.key}/uninstall`, { method: 'POST' });
      toast(t('Plugin uninstalled'), 'success', t(confirming.name));
      setConfirming(null);
      refetch();
    } catch (cause) {
      toast(t('Could not update the plugin'), 'error', (cause as Error).message);
    } finally {
      setBusyKey(null);
    }
  }

  async function toggle(plugin: Plugin) {
    setBusyKey(plugin.key);
    try {
      await api(`/plugins/${plugin.key}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !plugin.enabled }),
      });
      toast(
        plugin.enabled ? t('Plugin disabled') : t('Plugin enabled'),
        'success',
        t(plugin.name),
      );
      refetch();
    } catch (cause) {
      toast(t('Could not update the plugin'), 'error', (cause as Error).message);
    } finally {
      setBusyKey(null);
    }
  }

  const filters: Array<{ value: Filter; label: string; count: number }> = [
    { value: 'all', label: 'All plugins', count: counts?.total ?? 0 },
    { value: 'installed', label: 'Installed', count: counts?.installed ?? 0 },
    { value: 'available', label: 'Available', count: counts?.available ?? 0 },
  ];

  return (
    <AppShell>
      <div className="space-y-4">
        <PageHeader
          title={t('Plugins')}
          description={t('Install, enable and remove modules that extend the workspace.')}
          meta={<Badge tone="gray">{t('{count} installed', { count: counts?.installed ?? 0 })}</Badge>}
        />

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="px-4 py-3">
            <p className="text-[11px] text-muted">{t('Catalogue')}</p>
            <p className="mt-0.5 text-[20px] font-semibold tabular-nums text-ink">{counts?.total ?? 0}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-[11px] text-muted">{t('Installed')}</p>
            <p className="mt-0.5 text-[20px] font-semibold tabular-nums text-ink">{counts?.installed ?? 0}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-[11px] text-muted">{t('Enabled')}</p>
            <p className="mt-0.5 text-[20px] font-semibold tabular-nums text-ink">{counts?.enabled ?? 0}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-[11px] text-muted">{t('Available')}</p>
            <p className="mt-0.5 text-[20px] font-semibold tabular-nums text-ink">{counts?.available ?? 0}</p>
          </Card>
        </div>

        <Card className="p-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-0.5 rounded-lg border border-line bg-canvas/60 p-0.5">
              {filters.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setFilter(option.value)}
                  className={cn(
                    'inline-flex h-[26px] items-center gap-1.5 rounded-[6px] px-2.5 text-[11.5px] transition',
                    filter === option.value
                      ? 'bg-white font-medium text-ink shadow-[0_1px_2px_rgba(16,32,28,0.08)]'
                      : 'text-muted hover:text-ink',
                  )}
                >
                  {t(option.label)}
                  <span className="tabular-nums text-faint">{option.count}</span>
                </button>
              ))}
            </div>
            <div className="ml-auto w-full sm:w-[240px]">
              <SearchInput value={query} onChange={setQuery} placeholder={t('Search plugins…')} />
            </div>
          </div>
        </Card>

        {error ? <ErrorState message={error} onRetry={refetch} /> : null}

        {loading && !data ? (
          <div className="grid gap-3 md:grid-cols-2">
            <div className="h-[176px] animate-pulse rounded-xl border border-line bg-canvas" />
            <div className="h-[176px] animate-pulse rounded-xl border border-line bg-canvas" />
          </div>
        ) : visible.length === 0 ? (
          <Card>
            <EmptyState
              icon="puzzle"
              title={t('No plugins match your filters')}
              description={t('Adjust the filter or search for another module.')}
            />
          </Card>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {visible.map((plugin) => (
              <Card key={plugin.key} className="flex flex-col p-4">
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      'inline-flex size-10 shrink-0 items-center justify-center rounded-[10px]',
                      plugin.installed && plugin.enabled
                        ? 'bg-brand-50 text-brand-700'
                        : 'bg-canvas text-faint',
                    )}
                  >
                    <Icon name="puzzle" size={19} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-[13.5px] font-semibold text-ink">
                        <button
                          type="button"
                          className="text-left transition hover:text-brand-700"
                          onClick={() => setDetail(plugin)}
                        >
                          {t(plugin.name)}
                        </button>
                      </p>
                      <span className="font-mono text-[10.5px] text-faint">v{plugin.version}</span>
                      {plugin.builtin ? <Badge tone="gray">{t('Built-in')}</Badge> : null}
                      <Badge tone={CATEGORY_TONE[plugin.category] ?? 'gray'}>
                        {t(plugin.category)}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[11.5px] leading-5 text-muted">{plugin.description}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[10.5px] text-faint">
                      <span className="font-mono">{plugin.key}</span>
                      {plugin.installed && plugin.installedAt ? (
                        <span>
                          {t('Installed {date}', { date: formatDate(plugin.installedAt) })}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  {plugin.installed ? (
                    <>
                      <Switch
                        checked={plugin.enabled}
                        disabled={busyKey === plugin.key}
                        onChange={() => toggle(plugin)}
                        label={t('Toggle {name}', { name: t(plugin.name) })}
                      />
                      <span className="text-[11.5px] text-muted">
                        {plugin.enabled ? t('Enabled') : t('Disabled')}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="info"
                        onClick={() => setDetail(plugin)}
                      >
                        {t('Details')}
                      </Button>
                      {plugin.key === 'csv-export' && plugin.enabled ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          icon="download"
                          loading={exporting}
                          onClick={generateExport}
                        >
                          {t('Generate orders export')}
                        </Button>
                      ) : null}
                      <span className="flex-1" />
                      {plugin.builtin ? (
                        <span className="text-[10.5px] text-faint">
                          {t('Built-in plugins cannot be uninstalled')}
                        </span>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon="trash"
                          className="text-rose-600 hover:bg-rose-50"
                          onClick={() => setConfirming(plugin)}
                        >
                          {t('Uninstall')}
                        </Button>
                      )}
                    </>
                  ) : (
                    <>
                      <Badge tone="amber">{t('Not installed')}</Badge>
                      <span className="flex-1" />
                      <Button
                        size="sm"
                        variant="primary"
                        icon="plus"
                        loading={busyKey === plugin.key}
                        onClick={() => install(plugin)}
                      >
                        {t('Install')}
                      </Button>
                    </>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {csvEnabled ? (
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <Card>
            <div className="border-b border-line px-4 py-3">
              <p className="text-[13px] font-medium text-ink">{t('Export history')}</p>
              <p className="mt-0.5 text-[11px] text-muted">
                {t('Generated in the background, downloadable for review.')}
              </p>
            </div>
            <div className="divide-y divide-line px-4 pb-2">
              {(exports?.items ?? []).length === 0 ? (
                <p className="py-6 text-center text-[12px] text-muted">{t('No exports yet')}</p>
              ) : (
                (exports?.items ?? []).map((file) => (
                  <div key={file.id} className="flex items-center gap-3 py-2.5 text-[11.5px]">
                    <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink-soft">
                      {file.name}
                    </span>
                    <span className="text-faint">
                      {t('{count} rows', { count: file.rowCount })}
                    </span>
                    <a
                      href={`/api/plugins/csv-export/jobs/${file.id}/download`}
                      className="text-brand-700 hover:underline"
                    >
                      {t('Download')}
                    </a>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card>
            <div className="border-b border-line px-4 py-3">
              <p className="text-[13px] font-medium text-ink">{t('Export jobs')}</p>
              <p className="mt-0.5 text-[11px] text-muted">
                {t('Durable queue records, including failures.')}
              </p>
            </div>
            <div className="divide-y divide-line px-4 pb-2">
              {(exports?.jobs ?? []).length === 0 ? (
                <p className="py-6 text-center text-[12px] text-muted">{t('No export jobs yet')}</p>
              ) : (
                (exports?.jobs ?? []).map((job) => (
                  <div key={job.id} className="flex items-center gap-2 py-2.5 text-[11.5px]">
                    <Badge tone={job.status === 'done' ? 'green' : job.status === 'failed' ? 'red' : 'amber'}>
                      {job.status}
                    </Badge>
                    <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink-soft">
                      {job.id.slice(0, 8)}
                    </span>
                    <span className="text-faint">{formatDateTime(job.createdAt)}</span>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      ) : null}

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail ? t(detail.name) : ''}
        description={detail ? `${detail.key} · v${detail.version} · ${detail.author}` : undefined}
        footer={
          <Button variant="ghost" onClick={() => setDetail(null)}>
            {t('Close')}
          </Button>
        }
      >
        {detail ? (
          <div className="space-y-4">
            <p className="text-[12.5px] leading-5 text-ink-soft">{detail.description}</p>

            <div className="grid grid-cols-2 gap-3 text-[11.5px]">
              <div>
                <p className="text-faint">{t('Route prefix')}</p>
                <p className="mt-0.5 font-mono text-ink-soft">{detail.routePrefix ?? '—'}</p>
              </div>
              <div>
                <p className="text-faint">{t('Admin page')}</p>
                <p className="mt-0.5 text-ink-soft">{detail.hasPage ? t('Yes') : t('No')}</p>
              </div>
              <div>
                <p className="text-faint">{t('Job types')}</p>
                <p className="mt-0.5 font-mono text-ink-soft">
                  {detail.jobTypes.length > 0 ? detail.jobTypes.join(', ') : '—'}
                </p>
              </div>
              <div>
                <p className="text-faint">{t('Homepage')}</p>
                {detail.homepage ? (
                  <a
                    href={detail.homepage}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-0.5 block truncate text-brand-700 hover:underline"
                  >
                    {detail.homepage}
                  </a>
                ) : (
                  <p className="mt-0.5 text-ink-soft">—</p>
                )}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[11.5px] text-faint">{t('Permissions')}</p>
              <div className="flex flex-wrap gap-1.5">
                {detail.permissions.length === 0 ? (
                  <span className="text-[11.5px] text-muted">{t('None declared')}</span>
                ) : (
                  detail.permissions.map((permission) => (
                    <Badge key={permission} tone="blue">
                      {permission}
                    </Badge>
                  ))
                )}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[11.5px] text-faint">{t('Dependencies')}</p>
              <div className="flex flex-wrap gap-1.5">
                {detail.dependencies.length === 0 ? (
                  <span className="text-[11.5px] text-muted">{t('No dependencies')}</span>
                ) : (
                  detail.dependencies.map((dependency) => {
                    const satisfied = items.some(
                      (plugin) => plugin.key === dependency && plugin.installed,
                    );
                    return (
                      <Badge key={dependency} tone={satisfied ? 'green' : 'red'}>
                        {dependency}
                      </Badge>
                    );
                  })
                )}
              </div>
            </div>

            {detail.installed ? <PluginConfigForm plugin={detail} /> : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(confirming)}
        onClose={() => setConfirming(null)}
        title={t('Uninstall {name}', { name: confirming ? t(confirming.name) : '' })}
        description={t('The plugin is removed from the workspace. Existing data stays untouched.')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirming(null)}>
              {t('Cancel')}
            </Button>
            <Button variant="danger" loading={busyKey === confirming?.key} onClick={uninstall}>
              {t('Uninstall')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-soft">{confirming?.description}</p>
      </Modal>
    </AppShell>
  );
}
