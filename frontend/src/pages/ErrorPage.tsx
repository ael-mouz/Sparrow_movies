import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { ErrorTicket } from '../components/ErrorTicket';
import { isStaleBuild, reloadOnce } from '../lib/reload';
import { NotFoundPage } from './NotFoundPage';

/** Shown when a page fails to load or crashes. A page from an older deploy reloads itself once. */
export function ErrorPage() {
  const { t } = useTranslation();
  const error = useRouteError();
  const stale = isStaleBuild(error);
  const offline = typeof navigator !== 'undefined' && !navigator.onLine;

  useEffect(() => {
    if (stale && !offline) reloadOnce();
  }, [stale, offline]);

  if (isRouteErrorResponse(error) && error.status === 404) return <main className="flex min-h-dvh items-center bg-night text-paper"><NotFoundPage /></main>;

  const kind = offline ? 'offline' : stale ? 'update' : 'crash';
  return (
    <main className="flex min-h-dvh items-center bg-night text-paper">
      <ErrorTicket
        code={offline ? '—' : '500'}
        label={t(`errors.${kind}Label`)}
        title={t(`errors.${kind}Title`)}
        body={t(`errors.${kind}Body`)}
      >
        <button type="button" className="btn btn-lamp" onClick={() => window.location.reload()}>{t('errors.retry')}</button>
        <Link to="/" reloadDocument className="btn btn-quiet">{t('notFound.back')}</Link>
      </ErrorTicket>
    </main>
  );
}
