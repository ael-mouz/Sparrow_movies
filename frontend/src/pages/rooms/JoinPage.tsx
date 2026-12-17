import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Ticket } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { Alert } from '../../components/form';
import { Cover } from '../../components/Poster';
import { api } from '../../lib/api';
import type { InvitePreview } from '../../lib/types';

export function JoinPage() {
  const { t, i18n } = useTranslation();
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const invite = useQuery({ queryKey: ['invite', code], queryFn: () => api<InvitePreview>(`/invites/${encodeURIComponent(code)}`), retry: false });
  const take = useMutation({
    mutationFn: () => api<{ roomId: string }>(`/invites/${encodeURIComponent(code)}`, { method: 'POST' }),
    onSuccess: ({ roomId }) => {
      void qc.invalidateQueries({ queryKey: ['rooms'] });
      void navigate(`/rooms/${roomId}`);
    },
  });

  if (invite.isPending) return <div className="mx-auto my-10 h-96 w-full max-w-3xl animate-pulse rounded-3xl bg-paper/6" />;
  if (invite.isError) return <p className="m-auto p-6 text-haze">{t('join.invalid')}</p>;
  const r = invite.data;
  return (
    <section className="mx-auto my-10 flex w-full max-w-3xl flex-col gap-8 px-5 sm:flex-row sm:items-center">
      <Cover url={r.movie.coverUrl} title={r.movie.title} className="aspect-[2/3] w-44 shrink-0 rounded-2xl shadow-2xl shadow-black/60 sm:w-56" />
      <div className="flex min-w-0 flex-col items-start gap-3">
        <p className="font-semibold text-lamp">{t('join.title')}</p>
        <h1 className="font-display text-4xl font-extrabold leading-tight">{r.name}</h1>
        <p className="text-paper/80">{t('join.by', { name: r.host.username })} <strong className="text-paper">{r.movie.title}</strong></p>
        {r.startsAt && (
          <p className="flex items-center gap-2 text-sm font-semibold text-paper/80">
            <CalendarClock aria-hidden="true" className="size-4 text-lamp" />
            {new Date(r.startsAt).toLocaleString(i18n.resolvedLanguage, { dateStyle: 'full', timeStyle: 'short' })}
          </p>
        )}
        <p className="text-sm text-haze">{t('join.guests', { count: r.guests })}</p>
        {take.isError && <Alert>{take.error.message}</Alert>}
        <div className="mt-3">
          {r.joined ? (
            <Link to={`/rooms/${r.id}`} className="btn btn-lamp h-12 px-7 text-base">{t('join.enter')}</Link>
          ) : r.full ? (
            <Alert>{t('join.full')}</Alert>
          ) : (
            <button type="button" disabled={take.isPending} onClick={() => take.mutate()} className="btn btn-lamp h-12 px-7 text-base">
              <Ticket aria-hidden="true" className="size-5" /> {t('join.take')}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
