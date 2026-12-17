import { useQuery } from '@tanstack/react-query';
import { Info, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Rating } from '../../components/Poster';
import { usePrefetchMovie } from '../../lib/usePrefetchMovie';
import { api } from '../../lib/api';
import type { MovieCard, MovieDetails } from '../../lib/types';

/** The film on tonight's bill: a full-width still, its title set large, and the way in. */
export function Spotlight({ movie }: { movie: MovieCard }) {
  const { t } = useTranslation();
  const prefetch = usePrefetchMovie(movie.id);
  const details = useQuery({
    queryKey: ['movie', movie.id],
    queryFn: () => api<MovieDetails>(`/movies/${encodeURIComponent(movie.id)}`),
    staleTime: 60_000,
  });
  const summary = details.data?.summary;
  const image = movie.backdropUrl ?? movie.coverUrl;
  const hours = details.data?.runtimeMin ? `${Math.floor(details.data.runtimeMin / 60)}h ${details.data.runtimeMin % 60}m` : null;

  return (
    <section aria-labelledby="spotlight-title" className="relative -mt-16 flex min-h-[min(78vh,46rem)] items-end overflow-hidden">
      {image && (
        <img
          src={image}
          alt=""
          className={`absolute inset-0 size-full animate-[lamp-on_1.4s_var(--ease-out-soft)_both] object-cover ${movie.backdropUrl ? 'object-[50%_30%]' : 'scale-110 blur-2xl'}`}
        />
      )}
      {/* the room falls into darkness at the edges, like light thrown on a screen */}
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_top,var(--color-night)_4%,rgb(19_15_24/0.55)_45%,rgb(19_15_24/0.15)_75%,rgb(19_15_24/0.6))]" />
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_right,rgb(19_15_24/0.92),rgb(19_15_24/0.35)_55%,transparent)]" />

      <div className="relative mx-auto w-full max-w-[90rem] px-5 pb-14 pt-32 sm:px-10 sm:pb-20">
        <div className="max-w-2xl animate-[rise_.7s_.35s_var(--ease-out-soft)_both]">
          <h1 id="spotlight-title" className="font-display text-5xl font-extrabold leading-[0.95] sm:text-7xl">
            {movie.title}
          </h1>
          <p className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.9375rem] font-semibold text-paper/80">
            {movie.year && <span className="tabular-nums">{movie.year}</span>}
            {hours && <span>{hours}</span>}
            <Rating value={movie.rating} />
            {movie.genres.slice(0, 2).map((g) => (
              <span key={g}>{g}</span>
            ))}
          </p>
          {summary && <p className="mt-4 line-clamp-3 max-w-xl text-base leading-relaxed text-paper/75 sm:text-lg">{summary}</p>}
          <div className="mt-8 flex flex-wrap gap-3">
            {(movie.playable || details.data?.trailerKey) && (
              <Link to={`/movies/${movie.id}?play=1`} onMouseEnter={prefetch} className="btn btn-lamp h-12 px-7 text-base">
                <Play aria-hidden="true" className="size-5 fill-night" /> {movie.playable ? t('movie.watch') : t('movie.watchTrailer')}
              </Link>
            )}
            <Link to={`/movies/${movie.id}`} onMouseEnter={prefetch} className="btn btn-soft h-12 px-6 text-base backdrop-blur">
              <Info aria-hidden="true" className="size-5" /> {t('movie.details')}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
