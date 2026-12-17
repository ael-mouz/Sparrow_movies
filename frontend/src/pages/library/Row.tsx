import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Poster } from '../../components/Poster';
import type { MovieCard } from '../../lib/types';

/** One shelf of films that scrolls sideways. */
export function Row({ id, title, items }: { id: string; title: string; items: MovieCard[] }) {
  const { t } = useTranslation();
  const list = useRef<HTMLUListElement>(null);
  const scroll = (dir: 1 | -1) => list.current?.scrollBy({ left: dir * list.current.clientWidth * 0.85, behavior: 'smooth' });
  return (
    <section aria-labelledby={`row-${id}`} className="group/row">
      <div className="mx-auto flex w-full max-w-[90rem] items-end justify-between px-5 sm:px-10">
        <h2 id={`row-${id}`} className="font-display text-2xl font-bold">{title}</h2>
        <div className="hidden gap-1 sm:flex">
          <button type="button" onClick={() => scroll(-1)} aria-label={t('library.scrollBack')} className="grid size-9 place-items-center rounded-full bg-paper/6 text-haze hover:bg-paper/12 hover:text-paper">
            <ChevronLeft className="size-5" />
          </button>
          <button type="button" onClick={() => scroll(1)} aria-label={t('library.scrollOn')} className="grid size-9 place-items-center rounded-full bg-paper/6 text-haze hover:bg-paper/12 hover:text-paper">
            <ChevronRight className="size-5" />
          </button>
        </div>
      </div>
      <ul
        ref={list}
        className="no-scrollbar mt-4 flex snap-x scroll-px-5 gap-4 overflow-x-auto px-5 pb-2 pt-1 sm:scroll-px-10 sm:px-10 xl:px-[max(2.5rem,calc((100vw-90rem)/2+2.5rem))]"
      >
        {items.map((m) => (
          <li key={m.id} className="w-36 shrink-0 snap-start sm:w-44">
            <Poster movie={m} />
          </li>
        ))}
      </ul>
    </section>
  );
}
