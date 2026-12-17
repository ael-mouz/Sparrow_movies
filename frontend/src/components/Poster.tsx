import { Play, Star } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { MovieCard } from '../lib/types';
import { usePrefetchMovie } from '../lib/usePrefetchMovie';
import { PreviewCard } from './PreviewCard';

export function Rating({ value, className = '' }: { value: number | null; className?: string }) {
  const { t } = useTranslation();
  if (value === null) return null;
  return (
    <span className={`inline-flex items-center gap-1 font-mono text-[0.8125rem] tabular ${className}`} aria-label={t('library.ratingOf', { value: value.toFixed(1) })}>
      <Star aria-hidden="true" className="size-3 fill-lamp text-lamp" />
      {value.toFixed(1)}
    </span>
  );
}

export function Cover({ url, title, className = '' }: { url: string | null; title: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) {
    return (
      <div className={`grid place-items-center bg-[radial-gradient(circle_at_30%_20%,#3a2b20,#1f1812)] p-4 text-center font-display text-lg text-paper/80 ${className}`}>
        {title}
      </div>
    );
  }
  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      data-loading=""
      onLoad={(e) => e.currentTarget.removeAttribute('data-loading')}
      className={`bg-plum object-cover transition-opacity duration-500 data-[loading]:opacity-0 ${className}`}
    />
  );
}

/**
 * After the pointer rests on a poster, a wider preview card opens over it; it stays while the
 * pointer moves onto the card and closes on scroll. Never on touch screens or under reduced motion.
 */
function useHoverCard() {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const openTimer = useRef<number>(0);
  const closeTimer = useRef<number>(0);
  const el = useRef<HTMLElement | null>(null);
  useEffect(() => () => {
    window.clearTimeout(openTimer.current);
    window.clearTimeout(closeTimer.current);
  }, []);
  useEffect(() => {
    if (!anchor) return;
    const close = () => setAnchor(null);
    window.addEventListener('scroll', close, { passive: true, capture: true });
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, { capture: true });
      window.removeEventListener('resize', close);
    };
  }, [anchor]);
  const canHover = typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches;
  const keep = () => window.clearTimeout(closeTimer.current);
  const leave = () => {
    window.clearTimeout(openTimer.current);
    closeTimer.current = window.setTimeout(() => setAnchor(null), 160);
  };
  return {
    anchor,
    keep,
    leave,
    enter: (target: HTMLElement) => {
      if (!canHover) return;
      keep();
      el.current = target;
      openTimer.current = window.setTimeout(() => {
        const frame = el.current?.querySelector('[data-frame]');
        if (frame) setAnchor(frame.getBoundingClientRect());
      }, 700);
    },
  };
}

export function Poster({ movie, wide = false }: { movie: MovieCard; wide?: boolean }) {
  const { t } = useTranslation();
  const prefetch = usePrefetchMovie(movie.id);
  const card = useHoverCard();
  const progress = movie.progress && movie.progress.duration > 0 ? movie.progress.position / movie.progress.duration : null;
  return (
    <>
    {card.anchor && <PreviewCard movie={movie} anchor={card.anchor} onEnter={card.keep} onLeave={card.leave} />}
    <Link
      to={`/movies/${movie.id}`}
      viewTransition
      onMouseEnter={(e) => {
        prefetch();
        card.enter(e.currentTarget);
      }}
      onMouseLeave={card.leave}
      onFocus={prefetch}
      className="lift group block rounded-xl focus-visible:outline-offset-4"
    >
      <div data-frame className={`zoom-frame relative rounded-xl bg-plum shadow-lg shadow-black/30 ${wide ? 'aspect-video' : 'aspect-[2/3]'}`}>
        <Cover url={wide ? (movie.backdropUrl ?? movie.coverUrl) : movie.coverUrl} title={movie.title} className="size-full" />
        {progress !== null && (
          <span className="absolute inset-x-0 bottom-0 h-1 bg-black/50" role="progressbar" aria-label={t('library.progress')} aria-valuenow={Math.round(progress * 100)}>
            <span className="block h-full bg-lamp" style={{ width: `${Math.round(progress * 100)}%` }} />
          </span>
        )}
        {progress === null && movie.watched && <span className="absolute inset-x-0 bottom-0 h-1 bg-lamp" aria-hidden="true" />}
        {movie.playable && (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-lamp px-1.5 py-0.5 text-[11px] font-medium text-night">
            <Play aria-hidden="true" className="size-2.5 fill-current" />
            {t('library.fullFilm')}
          </span>
        )}
      </div>
      <div className="mt-2.5 px-0.5">
        <h3 className="truncate font-sans text-[0.9375rem] font-medium tracking-normal text-paper">{movie.title}</h3>
        <p className="mt-0.5 flex items-center gap-3 text-[0.8125rem] text-haze">
          <span className="font-mono tabular">{movie.releaseDate ?? movie.year ?? t('library.unknownYear')}</span>
          <Rating value={movie.rating} className="text-haze" />
          {movie.role && <span className="truncate">{movie.role}</span>}
        </p>
      </div>
    </Link>
    </>
  );
}
