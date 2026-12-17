import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Cover } from '../../components/Poster';
import { api } from '../../lib/api';
import type { Room } from '../../lib/types';

export function RoomsPage() {
  const { t, i18n } = useTranslation();
  const rooms = useQuery({ queryKey: ['rooms'], queryFn: () => api<{ rooms: Room[] }>('/rooms') });
  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col gap-6 py-4">
      <h1 className="text-2xl font-semibold sm:text-3xl">{t('rooms.title')}</h1>
      {rooms.isPending && <div className="h-40 animate-pulse rounded-2xl bg-white/5" />}
      {rooms.data?.rooms.length === 0 && <p className="glass p-6 text-white/70">{t('rooms.empty')}</p>}
      <ul className="grid gap-4 sm:grid-cols-2">
        {rooms.data?.rooms.map((r) => (
          <li key={r.id}>
            <Link to={`/rooms/${r.id}`} className="glass flex gap-4 p-4 transition hover:bg-white/10">
              <Cover url={r.movie.coverUrl} title={r.movie.title} className="aspect-[2/3] w-20 shrink-0 rounded-lg" />
              <div className="flex min-w-0 flex-col gap-1">
                <p className="truncate text-lg font-semibold">{r.name}</p>
                <p className="truncate text-sm text-white/70">{r.movie.title}</p>
                <p className="text-xs text-white/50">{r.isHost ? t('rooms.youHost') : t('rooms.host', { name: r.host.username })}</p>
                {r.startsAt && (
                  <p className="text-xs text-gold">
                    {t('rooms.startsAt', { date: new Date(r.startsAt).toLocaleString(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' }) })}
                  </p>
                )}
                <span className="mt-auto w-fit rounded-full bg-curtain px-3 py-1 text-xs font-medium">{t('rooms.open')}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
