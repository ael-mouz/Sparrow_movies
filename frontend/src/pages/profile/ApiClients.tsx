import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../components/form';
import { api } from '../../lib/api';

export function ApiClients() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const list = useQuery({ queryKey: ['api-clients'], enabled: open, queryFn: () => api<{ clients: { clientId: string; createdAt: string }[] }>('/api-clients') });
  const create = useMutation({
    mutationFn: () => api<{ clientId: string; clientSecret: string }>('/api-clients', { method: 'POST' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['api-clients'] }),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api<void>(`/api-clients/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['api-clients'] }),
  });

  return (
    <details className="group mt-10 rounded-2xl ring-1 ring-line" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-6 py-4 marker:hidden">
        <span>
          <span className="block font-display text-lg font-bold">{t('apiClients.title')}</span>
          <span className="block text-sm text-haze">{t('apiClients.summary')}</span>
        </span>
        <ChevronDown aria-hidden className="size-5 shrink-0 text-haze transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-6 pb-6">
      <p className="text-sm text-haze">{t('apiClients.help')}</p>
      {create.data && (
        <div className="mt-4 flex flex-col gap-2">
          <Alert tone="ok">{t('apiClients.secretOnce')}</Alert>
          <code className="block break-all rounded-xl bg-black/40 p-3 text-xs">
            client_id: {create.data.clientId}
            <br />
            client_secret: {create.data.clientSecret}
          </code>
        </div>
      )}
      {(create.error ?? revoke.error) && <div className="mt-3"><Alert>{(create.error ?? revoke.error)!.message}</Alert></div>}
      <ul className="mt-4 flex flex-col gap-2 text-sm">
        {list.data?.clients.length === 0 && <li className="text-haze">{t('apiClients.none')}</li>}
        {list.data?.clients.map((c) => (
          <li key={c.clientId} className="flex items-center justify-between gap-2 rounded-xl bg-black/20 px-3 py-2">
            <span className="truncate font-mono text-xs">{c.clientId}</span>
            <span className="shrink-0 text-xs text-haze">{new Date(c.createdAt).toLocaleDateString(i18n.resolvedLanguage)}</span>
            <button type="button" className="shrink-0 text-xs font-semibold text-haze hover:text-paper" onClick={() => revoke.mutate(c.clientId)}>{t('apiClients.revoke')}</button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => create.mutate()} disabled={create.isPending}
        className="btn btn-sm btn-soft mt-4">
        {t('apiClients.create')}
      </button>
      </div>
    </details>
  );
}
