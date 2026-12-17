import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Poster } from '../../components/Poster';
import type { MovieCard } from '../../lib/types';

/** One shelf of films that scrolls sideways. */
export function Row({ id, title, items, wide = false, ranked = false }: { id: string; title: string; items: MovieCard[]; wide?: boolean; ranked?: boolean }) {
  const { t } = useTranslation();
  const list = useRef<HTMLUListElement>(null);
  const scroll = (dir: 1 | -1) => list.current?.scrollBy({ left: dir * list.current.clientWidth * 0.85, behavior: 'smooth' });
  return (
    <section aria-labelledby={`row-${id}`} className="group/row">
      <div className="wrap flex items-end justify-between">
        <h2 id={`row-${id}`} className="text-2xl sm:text-3xl">{title}</h2>
        <div className="hidden gap-1 sm:flex">
          <button type="button" onClick={() => scroll(-1)} aria-label={t('library.scrollBack')} className="grid size-11 place-items-center rounded-full bg-paper/6 text-haze hover:bg-paper/12 hover:text-paper">
            <ChevronLeft aria-hidden="true" className="size-5" />
          </button>
          <button type="button" onClick={() => scroll(1)} aria-label={t('library.scrollOn')} className="grid size-11 place-items-center rounded-full bg-paper/6 text-haze hover:bg-paper/12 hover:text-paper">
            <ChevronRight aria-hidden="true" className="size-5" />
          </button>
        </div>
      </div>
      <ul
        ref={list}
        className="no-scrollbar mt-5 flex snap-x scroll-px-[var(--gut)] gap-4 overflow-x-auto px-[max(var(--gut),calc((100vw-80rem)/2))] pb-2 pt-1"
      >
        {items.map((m, i) =>
          ranked ? (
            // a chart: the place in big outlined figures, the poster leaning on it
            <li key={m.id} className="flex shrink-0 snap-start items-end">
              <span aria-hidden="true" className="rank-figure -mr-4 select-none font-display text-[7rem] leading-[0.8] sm:-mr-5 sm:text-[9rem]">{i + 1}</span>
              <div className="relative w-32 sm:w-40">
                <span className="sr-only">{t('library.rank', { n: i + 1 })}</span>
                <Poster movie={m} />
              </div>
            </li>
          ) : (
            <li key={m.id} className={`shrink-0 snap-start ${wide ? 'w-64 sm:w-80' : 'w-36 sm:w-44'}`}>
              <Poster movie={m} wide={wide} />
            </li>
          ),
        )}
      </ul>
    </section>
  );
}
