import { Star } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { MovieCard } from '../lib/types';
import { usePrefetchMovie } from '../lib/usePrefetchMovie';

export function Rating({ value, className = '' }: { value: number | null; className?: string }) {
  if (value === null) return null;
  return (
    <span className={`inline-flex items-center gap-1 font-semibold tabular-nums ${className}`} aria-label={`IMDb ${value.toFixed(1)}`}>
      <Star aria-hidden="true" className="size-3.5 fill-lamp text-lamp" />
      {value.toFixed(1)}
    </span>
  );
}

export function Cover({ url, title, className = '' }: { url: string | null; title: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) {
    return (
      <div className={`grid place-items-center bg-[radial-gradient(circle_at_30%_20%,#3a2c40,#1c1622)] p-4 text-center font-display text-base font-semibold text-paper/80 ${className}`}>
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

export function Poster({ movie }: { movie: MovieCard }) {
  const { t } = useTranslation();
  const prefetch = usePrefetchMovie(movie.id);
  return (
    <Link to={`/movies/${movie.id}`} onMouseEnter={prefetch} onFocus={prefetch} className="group block rounded-xl focus-visible:outline-offset-4">
      <div className="relative overflow-hidden rounded-xl bg-plum shadow-lg shadow-black/30 transition duration-300 ease-out-soft group-hover:-translate-y-1 group-hover:shadow-black/60">
        <Cover url={movie.coverUrl} title={movie.title} className="aspect-[2/3] w-full transition-transform duration-500 ease-out-soft group-hover:scale-[1.03]" />
        {movie.watched && (
          <span className="absolute inset-x-0 bottom-0 h-1 bg-lamp" aria-label={t('library.watched')} title={t('library.watched')} />
        )}
        <span className={`absolute left-2 top-2 rounded-md px-1.5 py-0.5 text-[11px] font-bold backdrop-blur ${movie.playable ? 'bg-lamp text-night' : 'bg-black/60 text-paper/90'}`}>
          {movie.playable ? t('library.fullFilm') : t('library.trailer')}
        </span>
      </div>
      <div className="mt-2.5 px-0.5">
        <h3 className="truncate font-sans text-sm font-semibold tracking-normal text-paper">{movie.title}</h3>
        <p className="mt-0.5 flex items-center gap-3 text-[0.8125rem] text-haze">
          <span className="tabular-nums">{movie.year ?? t('library.unknownYear')}</span>
          <Rating value={movie.rating} className="text-haze" />
          {movie.watched && <span className="text-lamp">{t('library.watched')}</span>}
        </p>
      </div>
    </Link>
  );
}
