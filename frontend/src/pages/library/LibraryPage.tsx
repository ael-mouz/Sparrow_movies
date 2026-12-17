import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { Poster } from '../../components/Poster';
import { api } from '../../lib/api';
import type { MovieCard } from '../../lib/types';

interface Page {
  page: number;
  hasMore: boolean;
  items: MovieCard[];
}

const FILTER_KEYS = ['q', 'sort', 'order', 'genre', 'minRating', 'yearFrom', 'yearTo'] as const;

export function LibraryPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(FILTER_KEYS.flatMap((k) => (params.get(k) ? [[k, params.get(k)!]] : [])));
  const q = filters.q ?? '';

  const genres = useQuery({ queryKey: ['genres'], queryFn: () => api<{ genres: string[] }>('/library/genres') });
  const list = useInfiniteQuery({
    queryKey: ['library', filters],
    queryFn: ({ pageParam }) => api<Page>(`/library?${new URLSearchParams({ ...filters, page: String(pageParam) })}`),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  });

  // Next page loads by itself when the bottom of the list scrolls into view (no "load more" link).
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '600px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  function setFilter(key: (typeof FILTER_KEYS)[number], value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const select = 'glass rounded-full bg-hall/60 px-3 py-2 text-sm';

  return (
    <section className="mx-auto w-full max-w-7xl py-4">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold sm:text-3xl">{q ? t('library.resultsFor', { q }) : t('library.popular')}</h1>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('library.filters')}>
          <label className="sr-only" htmlFor="sort">{t('library.sortBy')}</label>
          <select id="sort" className={select} value={filters.sort ?? (q ? 'name' : 'popular')} onChange={(e) => setFilter('sort', e.target.value)}>
            {(['popular', 'name', 'year', 'rating'] as const).map((s) => (
              <option key={s} value={s} className="bg-hall">{t(`library.sort.${s}`)}</option>
            ))}
          </select>
          <label className="sr-only" htmlFor="order">{t('library.order')}</label>
          <select id="order" className={select} value={filters.order ?? ''} onChange={(e) => setFilter('order', e.target.value)}>
            <option value="" className="bg-hall">{t('library.orderDefault')}</option>
            <option value="asc" className="bg-hall">↑ {t('library.asc')}</option>
            <option value="desc" className="bg-hall">↓ {t('library.desc')}</option>
          </select>
          <label className="sr-only" htmlFor="genre">{t('library.genre')}</label>
          <select id="genre" className={select} value={filters.genre ?? ''} onChange={(e) => setFilter('genre', e.target.value)}>
            <option value="" className="bg-hall">{t('library.allGenres')}</option>
            {genres.data?.genres.map((g) => (
              <option key={g} value={g} className="bg-hall">{g}</option>
            ))}
          </select>
          <label className="sr-only" htmlFor="minRating">{t('library.minRating')}</label>
          <select id="minRating" className={select} value={filters.minRating ?? ''} onChange={(e) => setFilter('minRating', e.target.value)}>
            <option value="" className="bg-hall">{t('library.anyRating')}</option>
            {[5, 6, 7, 8].map((r) => (
              <option key={r} value={r} className="bg-hall">★ {r}+</option>
            ))}
          </select>
          <label className="sr-only" htmlFor="yearFrom">{t('library.yearFrom')}</label>
          <input id="yearFrom" type="number" inputMode="numeric" min={1850} max={2100} placeholder={t('library.yearFrom')} className={`${select} w-28`}
            defaultValue={filters.yearFrom} onBlur={(e) => setFilter('yearFrom', /^\d{4}$/.test(e.target.value) ? e.target.value : '')} />
          <label className="sr-only" htmlFor="yearTo">{t('library.yearTo')}</label>
          <input id="yearTo" type="number" inputMode="numeric" min={1850} max={2100} placeholder={t('library.yearTo')} className={`${select} w-28`}
            defaultValue={filters.yearTo} onBlur={(e) => setFilter('yearTo', /^\d{4}$/.test(e.target.value) ? e.target.value : '')} />
        </div>
      </div>

      {list.isError && <p className="glass p-6 text-center">{t('library.error')}</p>}
      {list.isPending && <SkeletonGrid />}
      {list.isSuccess && items.length === 0 && <p className="glass p-6 text-center text-white/70">{t('library.empty')}</p>}

      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {items.map((m) => (
          <li key={m.id}>
            <Poster movie={m} />
          </li>
        ))}
      </ul>
      <div ref={sentinel} aria-hidden="true" className="h-10" />
      {isFetchingNextPage && <SkeletonGrid count={6} />}
    </section>
  );
}

function SkeletonGrid({ count = 12 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="aspect-[2/3] animate-pulse rounded-xl bg-white/10" />
      ))}
    </div>
  );
}
