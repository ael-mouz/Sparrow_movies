import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { api } from '../lib/api';
import type { MovieCard, MovieDetails } from '../lib/types';

export function Rating({ value }: { value: number | null }) {
  if (value === null) return null;
  return (
    <span className="inline-flex items-center gap-1 text-sm font-semibold text-gold">
      {value.toFixed(1)}
      <span className="rounded bg-gold px-1 text-[10px] font-bold text-black">IMDb</span>
    </span>
  );
}

export function Cover({ url, title, className = '' }: { url: string | null; title: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) {
    return (
      <div className={`grid place-items-center bg-gradient-to-br from-curtain/70 to-hall p-3 text-center text-sm font-medium ${className}`}>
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
      className={`object-cover transition-opacity duration-500 data-[loading]:opacity-0 ${className}`}
    />
  );
}

export function Poster({ movie }: { movie: MovieCard }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  // start loading the details while the pointer is on the card, so the page opens instantly
  const prefetch = () =>
    void qc.prefetchQuery({ queryKey: ['movie', movie.id], queryFn: () => api<MovieDetails>(`/movies/${encodeURIComponent(movie.id)}`), staleTime: 60_000 });
  return (
    <Link
      to={`/movies/${movie.id}`}
      onMouseEnter={prefetch}
      onFocus={prefetch}
      className="group relative block overflow-hidden rounded-xl bg-white/5 ring-1 ring-white/10 transition hover:z-10 hover:scale-[1.04] hover:ring-screen/70 focus-visible:ring-2 focus-visible:ring-screen"
    >
      <Cover url={movie.coverUrl} title={movie.title} className={`aspect-[2/3] w-full ${movie.watched ? 'opacity-60' : ''}`} />
      {movie.watched && (
        <span className="absolute left-2 top-2 rounded-full bg-screen/90 px-2 py-0.5 text-[11px] font-semibold text-black">
          ✓ {t('library.watched')}
        </span>
      )}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/80 to-transparent p-3 pt-10">
        <h3 className="line-clamp-2 text-sm font-semibold leading-tight">{movie.title}</h3>
        <div className="mt-1 flex items-center justify-between text-xs text-white/70">
          <span>{movie.year ?? '—'}</span>
          <Rating value={movie.rating} />
        </div>
      </div>
    </Link>
  );
}
