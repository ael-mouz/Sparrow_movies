import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { SlidersHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { Poster } from '../../components/Poster';
import { api } from '../../lib/api';
import type { MovieCard } from '../../lib/types';
import { Row } from './Row';
import { Spotlight } from './Spotlight';

interface Page {
  page: number;
  hasMore: boolean;
  fuzzy?: boolean;
  items: MovieCard[];
}

/** a mood is a genre with a floor on the rating */
const MOODS = [
  { id: 'cozy', genre: 'Family', minRating: '6', tone: '#d9a95b' },
  { id: 'laugh', genre: 'Comedy', minRating: '6', tone: '#e8c17f' },
  { id: 'heart', genre: 'Romance', minRating: '6', tone: '#c2605a' },
  { id: 'edge', genre: 'Thriller', minRating: '6', tone: '#8e2a2c' },
  { id: 'scared', genre: 'Horror', minRating: '5', tone: '#5b6b4a' },
  { id: 'mind', genre: 'Science Fiction', minRating: '6', tone: '#5f86a8' },
  { id: 'epic', genre: 'Adventure', minRating: '6', tone: '#a8743a' },
] as const;

const FILTER_KEYS = ['q', 'sort', 'order', 'genre', 'minRating', 'yearFrom', 'yearTo', 'playable'] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

export function LibraryPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(FILTER_KEYS.flatMap((k) => (params.get(k) ? [[k, params.get(k)!]] : []))) as Partial<Record<FilterKey, string>>;
  const q = filters.q ?? '';
  const narrowed = Object.keys(filters).length > 0;
  const extraFilters = ['order', 'minRating', 'yearFrom', 'yearTo'].filter((k) => filters[k as FilterKey]).length;
  const [showFilters, setShowFilters] = useState(extraFilters > 0);

  const shelves = useQuery({
    queryKey: ['library-rows'],
    queryFn: () => api<{ rows: { id: string; items: MovieCard[] }[] }>('/library/rows'),
    enabled: !narrowed,
  });
  const cont = useQuery({ queryKey: ['continue'], queryFn: () => api<{ items: MovieCard[] }>('/me/continue'), enabled: !narrowed });
  const genres = useQuery({ queryKey: ['genres'], queryFn: () => api<{ genres: string[] }>('/library/genres') });
  const list = useInfiniteQuery({
    queryKey: ['library', filters],
    queryFn: ({ pageParam }) => api<Page>(`/library?${new URLSearchParams({ ...filters, page: String(pageParam) })}`),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  });

  // the next page loads by itself when the end of the grid comes into view
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '800px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  function setFilter(key: FilterKey, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const rows = narrowed ? [] : (shelves.data?.rows ?? []);
  const fallback = rows.flatMap((r) => r.items).find((m) => m.backdropUrl);
  // the week's chart: the most popular films, numbered
  const top10 = (rows.find((r) => r.id === 'popular')?.items ?? []).slice(0, 10);
  const grid = items;
  const mood = MOODS.find((m) => m.genre === filters.genre && (filters.minRating ?? '') === m.minRating);
  const pickMood = (m: (typeof MOODS)[number]) => {
    const next = new URLSearchParams(params);
    if (mood?.id === m.id) {
      next.delete('genre');
      next.delete('minRating');
    } else {
      next.set('genre', m.genre);
      next.set('minRating', m.minRating);
    }
    setParams(next, { replace: true });
    document.getElementById('grid-title')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const chip = (active: boolean) =>
    `min-h-11 shrink-0 rounded-full px-4 py-2 text-sm transition-colors ${active ? 'bg-paper text-night' : 'bg-paper/6 text-haze hover:bg-paper/10 hover:text-paper'}`;

  return (
    <>
      {!narrowed && <Spotlight fallback={fallback} />}
      {!narrowed && (
        <div className="flex flex-col gap-14 pb-16 pt-10">
          <section aria-labelledby="moods" className="wrap">
            <h2 id="moods" className="text-2xl sm:text-3xl">{t('library.moodTitle')}</h2>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
              {MOODS.map((m) => (
                <button key={m.id} type="button" onClick={() => pickMood(m)} aria-pressed={mood?.id === m.id}
                  className="lift group relative flex min-h-24 flex-col justify-end overflow-hidden rounded-2xl p-4 text-left ring-1 ring-line"
                  style={{ background: `radial-gradient(120% 90% at 0% 100%, ${m.tone}55, transparent 70%), var(--color-dusk)` }}>
                  <span className="text-[0.9375rem] text-paper">{t(`library.moods.${m.id}`)}</span>
                  <span className="text-xs text-haze">{m.genre}</span>
                </button>
              ))}
            </div>
          </section>
          {(cont.data?.items.length ?? 0) > 0 && <Row id="continue" title={t('library.continue')} items={cont.data!.items} wide />}
          {top10.length >= 5 && <Row id="top10" title={t('library.top10')} items={top10} ranked />}
          {rows.map((r) => (
            <Row key={r.id} id={r.id} title={t(`library.rows.${r.id}`)} items={r.items} />
          ))}
        </div>
      )}

      <section className={`wrap ${narrowed ? 'pt-8' : 'pt-4'}`} aria-labelledby="grid-title">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 id="grid-title" className="scroll-mt-24 text-2xl sm:text-3xl">
            {q ? t('library.resultsFor', { q }) : mood ? t(`library.moods.${mood.id}`) : (filters.genre ?? (rows.length ? t('library.everything') : t('library.popular')))}
          </h2>
          {q && list.data?.pages[0]?.fuzzy && <p className="w-full text-sm text-haze sm:order-last">{t('library.closeMatches')}</p>}
          <div className="flex items-center gap-2">
            <label className="sr-only" htmlFor="sort">{t('library.sortBy')}</label>
            <select id="sort" className="field h-10 w-auto cursor-pointer rounded-full pr-8 text-sm font-semibold" value={filters.sort ?? (q ? 'name' : 'popular')} onChange={(e) => setFilter('sort', e.target.value)}>
              {(['popular', 'name', 'year', 'rating'] as const).map((s) => (
                <option key={s} value={s} className="bg-dusk">{t(`library.sort.${s}`)}</option>
              ))}
            </select>
            <button type="button" aria-expanded={showFilters} aria-controls="more-filters" onClick={() => setShowFilters(!showFilters)} className={`btn btn-sm ${showFilters || extraFilters ? 'btn-soft' : 'btn-quiet'}`}>
              <SlidersHorizontal aria-hidden="true" className="size-4" />
              {t('library.filters')}
              {extraFilters > 0 && <span className="grid size-5 place-items-center rounded-full bg-lamp text-xs text-night">{extraFilters}</span>}
            </button>
          </div>
        </div>

        <div role="group" aria-label={t('library.genre')} className="no-scrollbar -mx-[var(--gut)] mt-5 flex gap-2 overflow-x-auto px-[var(--gut)]">
          <button type="button" aria-pressed={filters.playable === '1'} className={chip(filters.playable === '1')} onClick={() => setFilter('playable', filters.playable ? '' : '1')}>
            {t('library.onlyFull')}
          </button>
          <span aria-hidden="true" className="mx-1 w-px shrink-0 bg-line" />
          <button type="button" aria-pressed={!filters.genre} className={chip(!filters.genre)} onClick={() => setFilter('genre', '')}>
            {t('library.allGenres')}
          </button>
          {genres.data?.genres.map((g) => (
            <button key={g} type="button" aria-pressed={filters.genre === g} className={chip(filters.genre === g)} onClick={() => setFilter('genre', filters.genre === g ? '' : g)}>
              {g}
            </button>
          ))}
        </div>

        {showFilters && (
          <div id="more-filters" className="mt-4 flex animate-[rise_.2s_var(--ease-out-soft)] flex-wrap items-end gap-4 rounded-2xl bg-dusk p-4 ring-1 ring-line">
            <label className="flex flex-col gap-1.5 text-sm text-haze">
              {t('library.order')}
              <select className="field h-10 w-40 cursor-pointer" value={filters.order ?? ''} onChange={(e) => setFilter('order', e.target.value)}>
                <option value="" className="bg-dusk">{t('library.orderDefault')}</option>
                <option value="asc" className="bg-dusk">{t('library.asc')}</option>
                <option value="desc" className="bg-dusk">{t('library.desc')}</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm text-haze">
              {t('library.minRating')}
              <select className="field h-10 w-36 cursor-pointer" value={filters.minRating ?? ''} onChange={(e) => setFilter('minRating', e.target.value)}>
                <option value="" className="bg-dusk">{t('library.anyRating')}</option>
                {[5, 6, 7, 8].map((r) => (
                  <option key={r} value={r} className="bg-dusk">{r}+</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm text-haze">
              {t('library.yearFrom')}
              <input type="number" inputMode="numeric" min={1850} max={2100} placeholder="1920" className="field h-10 w-28"
                defaultValue={filters.yearFrom} onBlur={(e) => setFilter('yearFrom', /^\d{4}$/.test(e.target.value) ? e.target.value : '')} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm text-haze">
              {t('library.yearTo')}
              <input type="number" inputMode="numeric" min={1850} max={2100} placeholder="2025" className="field h-10 w-28"
                defaultValue={filters.yearTo} onBlur={(e) => setFilter('yearTo', /^\d{4}$/.test(e.target.value) ? e.target.value : '')} />
            </label>
            {extraFilters > 0 && (
              <button type="button" className="btn btn-sm btn-quiet" onClick={() => {
                const next = new URLSearchParams(params);
                ['order', 'minRating', 'yearFrom', 'yearTo'].forEach((k) => next.delete(k));
                setParams(next, { replace: true });
              }}>
                {t('library.clear')}
              </button>
            )}
          </div>
        )}

        <div className="mt-8">
          {list.isError && <p className="py-16 text-center text-haze">{t('library.error')}</p>}
          {list.isPending && <SkeletonGrid />}
          {list.isSuccess && items.length === 0 && <p className="py-16 text-center text-haze">{t('library.empty')}</p>}
          <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {grid.map((m) => (
              <li key={m.id}>
                <Poster movie={m} />
              </li>
            ))}
          </ul>
          <div ref={sentinel} aria-hidden="true" className="h-10" />
          {isFetchingNextPage && <SkeletonGrid count={6} />}
        </div>
      </section>
    </>
  );
}

function SkeletonGrid({ count = 12 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i}>
          <div className="aspect-[2/3] animate-pulse rounded-xl bg-paper/6" />
          <div className="mt-3 h-3 w-3/4 rounded bg-paper/6" />
        </div>
      ))}
    </div>
  );
}
