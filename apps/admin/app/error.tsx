'use client';

import { useEffect } from 'react';
import { Icon } from '@/components/icons';
import { Button, Card } from '@/components/ui';
import { useI18n } from '@/lib/i18n';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useI18n();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <Card className="w-full max-w-md p-6 text-center">
        <span className="mx-auto mb-3 flex size-10 items-center justify-center rounded-full bg-rose-50 text-rose-600">
          <Icon name="alert" size={18} />
        </span>
        <h1 className="text-[15px] font-semibold text-ink">{t('Something went wrong')}</h1>
        <p className="mt-1 text-[12.5px] leading-5 text-muted">
          {t('This screen could not be rendered. Retry, or reload the workspace if it keeps failing.')}
        </p>
        <div className="mt-4 flex justify-center gap-2">
          <Button variant="primary" icon="refresh" onClick={reset}>
            {t('Try again')}
          </Button>
          <Button variant="secondary" onClick={() => window.location.reload()}>
            {t('Reload')}
          </Button>
        </div>
      </Card>
    </div>
  );
}
