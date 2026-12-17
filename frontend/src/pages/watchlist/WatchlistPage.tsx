import { useQuery } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Poster } from '../../components/Poster';
import { api } from '../../lib/api';
import type { MovieCard } from '../../lib/types';

/** Films saved for later, and the ones you asked to be reminded of. */
export function WatchlistPage() {
  const { t } = useTranslation();
  const list = useQuery({ queryKey: ['watchlist'], queryFn: () => api<{ items: MovieCard[] }>('/me/watchlist') });
  const items = list.data?.items ?? [];
  const today = new Date().toISOString().slice(0, 10);
  const soon = items.filter((m) => m.releaseDate && m.releaseDate > today);
  const now = items.filter((m) => !soon.includes(m));
  return (
    <div className="wrap pb-12 pt-10">
      <h1 className="text-5xl sm:text-6xl">{t('watchlist.title')}</h1>
      {list.isPending && <div className="mt-10 h-64 animate-pulse rounded-2xl bg-dusk" />}
      {list.isSuccess && items.length === 0 && (
        <div className="mt-10 flex max-w-lg flex-col items-start gap-4 rounded-2xl bg-dusk p-8 ring-1 ring-line">
          <Bookmark aria-hidden="true" className="size-8 text-lamp" />
          <p className="text-lg">{t('watchlist.empty')}</p>
          <Link to="/library" className="btn btn-lamp">{t('watchlist.find')}</Link>
        </div>
      )}
      {now.length > 0 && (
        <ul className="mt-10 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {now.map((m) => <li key={m.id}><Poster movie={m} /></li>)}
        </ul>
      )}
      {soon.length > 0 && (
        <section aria-labelledby="later" className="mt-16">
          <h2 id="later" className="text-3xl">{t('watchlist.later')}</h2>
          <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {soon.map((m) => <li key={m.id}><Poster movie={m} /></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
