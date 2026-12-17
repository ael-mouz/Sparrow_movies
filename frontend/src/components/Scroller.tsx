import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * A titled row that scrolls sideways: arrow buttons when there is more to see, a thin scrollbar
 * on devices with a mouse, swipe on touch, and arrow keys once the row has focus.
 */
export function Scroller({ id, title, children, gap = 'gap-3' }: { id: string; title: string; children: ReactNode; gap?: string }) {
  const { t } = useTranslation();
  const list = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = list.current;
    if (!el) return;
    setEdges({ start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    const el = list.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, children]);

  const scroll = (dir: 1 | -1) => list.current?.scrollBy({ left: dir * list.current.clientWidth * 0.85, behavior: 'smooth' });
  const overflowing = !(edges.start && edges.end);
  const arrow = 'grid size-11 place-items-center rounded-full bg-paper/6 text-haze transition-colors hover:bg-paper/12 hover:text-paper disabled:pointer-events-none disabled:opacity-30';

  return (
    <section aria-labelledby={`${id}-title`}>
      <div className="mb-5 flex items-end justify-between gap-4">
        <h2 id={`${id}-title`} className="text-2xl sm:text-3xl">{title}</h2>
        {overflowing && (
          <div className="flex gap-1">
            <button type="button" onClick={() => scroll(-1)} disabled={edges.start} aria-label={t('library.scrollBack')} aria-controls={`${id}-list`} className={arrow}>
              <ChevronLeft aria-hidden="true" className="size-5" />
            </button>
            <button type="button" onClick={() => scroll(1)} disabled={edges.end} aria-label={t('library.scrollOn')} aria-controls={`${id}-list`} className={arrow}>
              <ChevronRight aria-hidden="true" className="size-5" />
            </button>
          </div>
        )}
      </div>
      <div className="relative">
        <ul
          id={`${id}-list`}
          ref={list}
          onScroll={measure}
          tabIndex={overflowing ? 0 : undefined}
          aria-label={title}
          className={`row-scroll -mx-[var(--gut)] flex snap-x ${gap} overflow-x-auto scroll-px-[var(--gut)] px-[var(--gut)] pb-3 lg:mx-0 lg:scroll-px-0 lg:px-0`}
        >
          {children}
        </ul>
        {/* a soft fade tells the eye the row goes on */}
        {!edges.end && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 hidden w-16 bg-gradient-to-l from-night to-transparent lg:block" />}
        {!edges.start && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 hidden w-16 bg-gradient-to-r from-night to-transparent lg:block" />}
      </div>
    </section>
  );
}
