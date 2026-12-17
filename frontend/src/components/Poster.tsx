import { Play, Star } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { MovieCard } from '../lib/types';
import { usePrefetchMovie } from '../lib/usePrefetchMovie';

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

/** Muted trailer that starts after the pointer rests on a poster; never on touch screens. */
export function useHoverPreview(trailerKey: string | null) {
  const [show, setShow] = useState(false);
  const timer = useRef<number>(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const canHover = typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (prefers-reduced-motion: no-preference)').matches;
  if (!trailerKey || !canHover) return { show: false, bind: {} };
  return {
    show,
    bind: {
      onMouseEnter: () => {
        timer.current = window.setTimeout(() => setShow(true), 650);
      },
      onMouseLeave: () => {
        window.clearTimeout(timer.current);
        setShow(false);
      },
    },
  };
}

export function PreviewFrame({ trailerKey }: { trailerKey: string }) {
  return (
    <iframe
      title=""
      aria-hidden="true"
      tabIndex={-1}
      src={`https://www.youtube-nocookie.com/embed/${trailerKey}?autoplay=1&mute=1&controls=0&modestbranding=1&playsinline=1&rel=0&loop=1&playlist=${trailerKey}&start=8`}
      allow="autoplay; encrypted-media"
      className="pointer-events-none absolute inset-0 size-full scale-[1.35] animate-[page-in_.6s_ease-out] border-0"
    />
  );
}

export function Poster({ movie, wide = false }: { movie: MovieCard; wide?: boolean }) {
  const { t } = useTranslation();
  const prefetch = usePrefetchMovie(movie.id);
  const preview = useHoverPreview(movie.trailerKey);
  const progress = movie.progress && movie.progress.duration > 0 ? movie.progress.position / movie.progress.duration : null;
  return (
    <Link
      to={`/movies/${movie.id}`}
      viewTransition
      onMouseEnter={(e) => {
        prefetch();
        preview.bind.onMouseEnter?.();
        void e;
      }}
      onMouseLeave={preview.bind.onMouseLeave}
      onFocus={prefetch}
      className="lift group block rounded-xl focus-visible:outline-offset-4"
    >
      <div className={`zoom-frame relative rounded-xl bg-plum shadow-lg shadow-black/30 ${wide ? 'aspect-video' : 'aspect-[2/3]'}`}>
        <Cover url={wide ? (movie.backdropUrl ?? movie.coverUrl) : movie.coverUrl} title={movie.title} className="size-full" />
        {preview.show && movie.trailerKey && <PreviewFrame trailerKey={movie.trailerKey} />}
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
  );
}
