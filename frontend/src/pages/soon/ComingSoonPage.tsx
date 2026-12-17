import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Cover } from '../../components/Poster';
import { WatchlistButton } from '../../components/WatchlistButton';
import { api } from '../../lib/api';
import type { MovieCard } from '../../lib/types';

/** Monday of the week a date falls in, as YYYY-MM-DD. */
const weekOf = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};

/** Films out soon, week by week, each with a reminder toggle. */
export function ComingSoonPage() {
  const { t, i18n } = useTranslation();
  const cal = useQuery({ queryKey: ['calendar'], queryFn: () => api<{ items: MovieCard[] }>('/library/calendar') });
  const list = useQuery({ queryKey: ['watchlist'], queryFn: () => api<{ items: MovieCard[] }>('/me/watchlist') });
  const reminded = new Set((list.data?.items ?? []).filter((m) => m.remind).map((m) => m.id));
  const listed = new Set((list.data?.items ?? []).map((m) => m.id));
  const weeks = new Map<string, MovieCard[]>();
  for (const m of cal.data?.items ?? []) if (m.releaseDate) weeks.set(weekOf(m.releaseDate), [...(weeks.get(weekOf(m.releaseDate)) ?? []), m]);
  const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(i18n.language, { timeZone: 'UTC', ...o });

  return (
    <div className="wrap pb-12 pt-10">
      <h1 className="text-5xl sm:text-6xl">{t('soon.title')}</h1>
      <p className="mt-4 max-w-[52ch] text-haze">{t('soon.lead')}</p>
      {cal.isPending && <div className="mt-10 h-64 animate-pulse rounded-2xl bg-dusk" />}
      {cal.isSuccess && weeks.size === 0 && <p className="mt-10 text-haze">{t('soon.empty')}</p>}
      <ol className="mt-12 flex flex-col">
        {[...weeks.entries()].map(([week, films]) => (
          <li key={week} className="grid gap-5 border-t border-line py-8 md:grid-cols-12">
            <h2 className="text-2xl md:col-span-3">
              {t('soon.week', { date: fmt(week, { day: 'numeric', month: 'long' }) })}
            </h2>
            <ul className="grid gap-4 md:col-span-9 lg:grid-cols-2">
              {films.map((m) => (
                <li key={m.id} className="lift flex gap-4 rounded-2xl bg-dusk/70 p-3 ring-1 ring-line">
                  <Link to={`/movies/${m.id}`} viewTransition className="zoom-frame shrink-0 rounded-xl">
                    <Cover url={m.coverUrl} title={m.title} className="aspect-[2/3] w-20 rounded-xl sm:w-24" />
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <p className="font-mono text-sm tabular text-lamp">{fmt(m.releaseDate!, { weekday: 'short', day: 'numeric', month: 'short' })}</p>
                    <Link to={`/movies/${m.id}`} viewTransition className="mt-1 line-clamp-2 text-lg leading-snug text-paper hover:text-lamp-soft">{m.title}</Link>
                    <p className="mt-1 truncate text-sm text-haze">{m.genres.slice(0, 2).join(', ')}</p>
                    <div className="mt-auto pt-3">
                      <WatchlistButton movieId={m.id} inList={listed.has(m.id)} remind={reminded.has(m.id)} upcoming className="btn btn-sm btn-soft" />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}
