import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import type { YearInFilm } from '../../lib/types';

/** A number that rolls up from zero once, the first time it comes into view. */
function Count({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const [shown, setShown] = useState(value);
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = el.current;
    if (!node || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / 1100);
        setShown(value * (1 - Math.pow(1 - k, 3)));
        if (k < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    });
    io.observe(node);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [value]);
  return <span ref={el} className="font-mono tabular">{shown.toFixed(decimals)}</span>;
}

/** Your year at the cinema: films, hours, favourite genres and seat, month by month. */
export function YearPage() {
  const { t, i18n } = useTranslation();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const data = useQuery({ queryKey: ['year', year], queryFn: () => api<YearInFilm>(`/me/year?year=${year}`) });
  const y = data.data;
  const max = Math.max(1, ...(y?.months ?? [0]));
  const month = (i: number) => new Date(Date.UTC(2000, i, 15)).toLocaleDateString(i18n.language, { month: 'short', timeZone: 'UTC' });
  return (
    <div className="wrap pb-12 pt-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-5xl sm:text-6xl">{t('year.title', { year })}</h1>
        <div role="radiogroup" aria-label={t('year.pick')} className="flex gap-1 rounded-full bg-paper/6 p-1">
          {[thisYear - 1, thisYear].map((v) => (
            <button key={v} type="button" role="radio" aria-checked={year === v} onClick={() => setYear(v)}
              className={`min-h-10 rounded-full px-4 font-mono text-sm ${year === v ? 'bg-paper text-night' : 'text-haze hover:text-paper'}`}>{v}</button>
          ))}
        </div>
      </div>
      {data.isPending && <div className="mt-10 h-80 animate-pulse rounded-2xl bg-dusk" />}
      {y && (
        <>
          <dl className="mt-12 grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-line lg:grid-cols-4">
            {[
              [t('year.films'), <Count key="f" value={y.films} />],
              [t('year.hours'), <Count key="h" value={y.hours} decimals={1} />],
              [t('year.together'), <Count key="t" value={y.together} />],
              [t('year.seat'), <span key="s" className="font-mono">{y.favouriteSeat ?? '—'}</span>],
            ].map(([k, v]) => (
              <div key={String(k)} className="bg-dusk p-6">
                <dt className="text-sm text-haze">{k}</dt>
                <dd className="mt-2 text-5xl text-paper">{v}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-14 grid gap-12 lg:grid-cols-12">
            <section aria-labelledby="months" className="lg:col-span-8">
              <h2 id="months" className="text-3xl">{t('year.byMonth')}</h2>
              <div className="mt-6 flex h-56 items-end gap-[2px]" role="img" aria-label={t('year.chartLabel')}>
                {y.months.map((n, i) => (
                  <div key={i} className="group relative flex h-full flex-1 flex-col items-center justify-end gap-2">
                    <span className="pointer-events-none absolute -top-1 rounded-md bg-paper px-2 py-0.5 font-mono text-xs text-night opacity-0 transition-opacity group-hover:opacity-100">{n}</span>
                    <span className="w-full max-w-10 rounded-t-[4px] bg-lamp transition-[height] duration-700" style={{ height: `${n ? Math.max(4, (n / max) * 85) : 1}%`, opacity: n ? 1 : 0.25 }} />
                    <span className="text-[11px] text-haze">{month(i)}</span>
                  </div>
                ))}
              </div>
              <table className="sr-only">
                <caption>{t('year.byMonth')}</caption>
                <tbody>{y.months.map((n, i) => <tr key={i}><th scope="row">{month(i)}</th><td>{n}</td></tr>)}</tbody>
              </table>
            </section>
            <section aria-labelledby="genres" className="lg:col-span-4">
              <h2 id="genres" className="text-3xl">{t('year.genres')}</h2>
              {y.topGenres.length === 0 && <p className="mt-6 text-haze">{t('year.none')}</p>}
              <ol className="mt-6 flex flex-col gap-3">
                {y.topGenres.map((g, i) => (
                  <li key={g.genre} className="flex items-baseline gap-4 border-b border-line pb-3">
                    <span className="font-mono text-sm text-haze">{i + 1}</span>
                    <span className="flex-1 text-lg">{g.genre}</span>
                    <span className="font-mono text-sm text-haze">{t('year.filmCount', { count: g.count })}</span>
                  </li>
                ))}
              </ol>
              {y.ratings.count > 0 && <p className="mt-6 text-sm text-haze">{t('year.ratings', { count: y.ratings.count, average: y.ratings.average?.toFixed(1) })}</p>}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
