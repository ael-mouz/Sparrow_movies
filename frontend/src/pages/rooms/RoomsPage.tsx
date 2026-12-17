import { useQuery } from '@tanstack/react-query';
import { CalendarClock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Cover } from '../../components/Poster';
import { api } from '../../lib/api';
import type { Room } from '../../lib/types';

export function RoomsPage() {
  const { t, i18n } = useTranslation();
  const rooms = useQuery({ queryKey: ['rooms'], queryFn: () => api<{ rooms: Room[] }>('/rooms') });
  return (
    <section className="mx-auto flex w-full max-w-[90rem] flex-col gap-8 px-5 pt-8 sm:px-10">
      <div className="max-w-2xl">
        <h1 className="font-display text-4xl font-extrabold sm:text-5xl">{t('rooms.title')}</h1>
        <p className="mt-3 text-haze">{t('rooms.intro')}</p>
      </div>
      {rooms.isPending && <div className="h-40 animate-pulse rounded-3xl bg-paper/6" />}
      {rooms.data?.rooms.length === 0 && (
        <div className="panel flex flex-col items-start gap-4 p-8">
          <p className="max-w-lg text-paper/85">{t('rooms.empty')}</p>
          <Link to="/library" className="btn btn-lamp">{t('rooms.findFilm')}</Link>
        </div>
      )}
      <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {rooms.data?.rooms.map((r) => (
          <li key={r.id}>
            <Link to={`/rooms/${r.id}`} className="group relative flex h-full overflow-hidden rounded-3xl bg-dusk ring-1 ring-line transition hover:-translate-y-0.5 hover:ring-paper/20">
              <Cover url={r.movie.coverUrl} title={r.movie.title} className="aspect-[2/3] w-32 shrink-0" />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-5">
                <p className="text-sm text-haze">{r.isHost ? t('rooms.youHost') : t('rooms.host', { name: r.host.username })}</p>
                <p className="line-clamp-2 font-display text-xl font-bold leading-tight">{r.name}</p>
                <p className="truncate text-sm text-paper/70">{r.movie.title}</p>
                {r.startsAt && (
                  <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-lamp">
                    <CalendarClock aria-hidden="true" className="size-4" />
                    {new Date(r.startsAt).toLocaleString(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' })}
                  </p>
                )}
                <span className="mt-auto pt-3 text-sm font-bold text-paper group-hover:text-lamp">{t('rooms.open')}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
