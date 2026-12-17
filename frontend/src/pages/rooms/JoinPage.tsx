import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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

  if (invite.isPending) return <div className="mx-auto my-8 h-72 w-full max-w-md animate-pulse rounded-2xl bg-white/5" />;
  if (invite.isError) return <p className="glass m-auto p-6">{t('join.invalid')}</p>;
  const r = invite.data;
  return (
    <section className="glass mx-auto my-8 flex w-full max-w-lg flex-col items-center gap-4 p-6 text-center sm:p-8">
      <p className="text-xs font-semibold tracking-[0.3em] text-gold uppercase">{t('join.title')}</p>
      <Cover url={r.movie.coverUrl} title={r.movie.title} className="aspect-[2/3] w-36 rounded-xl shadow-xl" />
      <h1 className="text-2xl font-semibold">{r.name}</h1>
      <p className="text-white/70">{t('join.by', { name: r.host.username })} <strong>{r.movie.title}</strong></p>
      {r.startsAt && (
        <p className="text-sm text-gold">
          {t('rooms.startsAt', { date: new Date(r.startsAt).toLocaleString(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' }) })}
        </p>
      )}
      <p className="text-sm text-white/60">{t('join.guests', { count: r.guests })}</p>
      {take.isError && <Alert>{take.error.message}</Alert>}
      {r.joined ? (
        <Link to={`/rooms/${r.id}`} className="rounded-full bg-curtain px-6 py-3 font-medium hover:bg-curtain-light">{t('join.enter')}</Link>
      ) : r.full ? (
        <Alert>{t('join.full')}</Alert>
      ) : (
        <button type="button" disabled={take.isPending} onClick={() => take.mutate()} className="rounded-full bg-curtain px-6 py-3 font-medium hover:bg-curtain-light disabled:opacity-60">
          🎟 {t('join.take')}
        </button>
      )}
    </section>
  );
}
