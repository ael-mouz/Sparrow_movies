import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../components/form';
import { api } from '../../lib/api';

export function ApiClients() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['api-clients'], queryFn: () => api<{ clients: { clientId: string; createdAt: string }[] }>('/api-clients') });
  const create = useMutation({
    mutationFn: () => api<{ clientId: string; clientSecret: string }>('/api-clients', { method: 'POST' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['api-clients'] }),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api<void>(`/api-clients/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['api-clients'] }),
  });

  return (
    <section className="glass mx-auto mb-8 w-full max-w-md p-6 sm:p-8" aria-labelledby="api-title">
      <h2 id="api-title" className="text-lg font-semibold">{t('apiClients.title')}</h2>
      <p className="mt-1 text-sm text-white/70">{t('apiClients.help')}</p>
      {create.data && (
        <div className="mt-4 flex flex-col gap-2">
          <Alert tone="ok">{t('apiClients.secretOnce')}</Alert>
          <code className="block break-all rounded-lg bg-black/40 p-3 text-xs">
            client_id: {create.data.clientId}
            <br />
            client_secret: {create.data.clientSecret}
          </code>
        </div>
      )}
      {(create.error ?? revoke.error) && <div className="mt-3"><Alert>{(create.error ?? revoke.error)!.message}</Alert></div>}
      <ul className="mt-4 flex flex-col gap-2 text-sm">
        {list.data?.clients.length === 0 && <li className="text-white/50">{t('apiClients.none')}</li>}
        {list.data?.clients.map((c) => (
          <li key={c.clientId} className="flex items-center justify-between gap-2 rounded-lg bg-black/20 px-3 py-2">
            <span className="truncate font-mono text-xs">{c.clientId}</span>
            <span className="shrink-0 text-xs text-white/50">{new Date(c.createdAt).toLocaleDateString(i18n.resolvedLanguage)}</span>
            <button type="button" className="shrink-0 text-xs underline" onClick={() => revoke.mutate(c.clientId)}>{t('apiClients.revoke')}</button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => create.mutate()} disabled={create.isPending}
        className="glass mt-4 w-full rounded-full px-4 py-2.5 text-sm font-medium hover:bg-white/10">
        {t('apiClients.create')}
      </button>
    </section>
  );
}
