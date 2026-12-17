import { useQuery } from '@tanstack/react-query';
import { Info, Pause, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Rating } from '../../components/Poster';
import { WatchlistButton } from '../../components/WatchlistButton';
import { api } from '../../lib/api';
import type { MovieCard, MovieDetails } from '../../lib/types';
import { usePrefetchMovie } from '../../lib/usePrefetchMovie';

type Tonight = MovieCard & { summary: string | null; runtimeMin: number | null };

/**
 * Tonight's pick: one film a day, the same for everyone. Its still fills the screen,
 * then (on a desktop that allows motion) its trailer plays silently behind the words.
 */
export function Spotlight({ fallback }: { fallback?: MovieCard }) {
  const { t } = useTranslation();
  const pick = useQuery({ queryKey: ['tonight'], queryFn: () => api<{ movie: Tonight | null }>('/library/tonight'), staleTime: 30 * 60_000 });
  const movie: (MovieCard & Partial<Tonight>) | undefined = pick.data?.movie ?? fallback;
  const details = useQuery({
    queryKey: ['movie', movie?.id],
    queryFn: () => api<MovieDetails>(`/movies/${encodeURIComponent(movie!.id)}`),
    enabled: !!movie,
  });
  const prefetch = usePrefetchMovie(movie?.id ?? '');
  const [rolling, setRolling] = useState(false);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!movie?.trailerKey || !window.matchMedia('(min-width: 1024px) and (prefers-reduced-motion: no-preference)').matches) return;
    const id = window.setTimeout(() => setRolling(true), 1800);
    return () => window.clearTimeout(id);
  }, [movie?.trailerKey]);

  if (!movie) return pick.isPending ? <div className="-mt-[4.5rem] h-[100svh] animate-pulse bg-dusk" /> : null;
  const summary = movie.summary ?? details.data?.summary;
  const runtime = movie.runtimeMin ?? details.data?.runtimeMin;
  const image = movie.backdropUrl ?? movie.coverUrl;
  // a pick with no picture would leave an empty screen: the rows start the page instead
  if (!image) return null;

  return (
    <section aria-labelledby="spotlight-title" className="relative -mt-[4.5rem] flex h-[100svh] min-h-[34rem] items-end overflow-hidden">
      {image && <img src={image} alt="" className="absolute inset-0 size-full animate-[lamp-on_1.4s_var(--ease-out-soft)_both] object-cover object-[50%_30%]" />}
      {rolling && !paused && movie.trailerKey && (
        <iframe
          title=""
          aria-hidden="true"
          tabIndex={-1}
          src={`https://www.youtube-nocookie.com/embed/${movie.trailerKey}?autoplay=1&mute=1&controls=0&modestbranding=1&playsinline=1&rel=0&loop=1&playlist=${movie.trailerKey}&start=4`}
          allow="autoplay; encrypted-media"
          className="pointer-events-none absolute left-1/2 top-1/2 aspect-video min-h-full min-w-full -translate-x-1/2 -translate-y-1/2 scale-[1.2] animate-[page-in_1.2s_ease-out] border-0"
        />
      )}
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_top,var(--color-night)_2%,rgb(21_16_12/0.6)_38%,rgb(21_16_12/0.1)_70%,rgb(21_16_12/0.55))]" />
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_right,rgb(21_16_12/0.9),rgb(21_16_12/0.3)_55%,transparent)]" />

      <div className="wrap relative pb-16 sm:pb-20">
        <div className="max-w-2xl animate-[rise_.7s_.35s_var(--ease-out-soft)_both]">
          <p className="text-sm text-lamp">{t('library.tonight')}</p>
          <h1 id="spotlight-title" className="mt-3 text-5xl sm:text-7xl">{movie.title}</h1>
          <p className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.9375rem] text-paper/80">
            {movie.year && <span className="font-mono tabular">{movie.year}</span>}
            {runtime ? <span className="font-mono tabular">{Math.floor(runtime / 60)}h {runtime % 60}m</span> : null}
            <Rating value={movie.rating} className="text-paper/80" />
            {movie.genres.slice(0, 2).map((g) => <span key={g}>{g}</span>)}
          </p>
          {summary && <p className="mt-4 line-clamp-3 max-w-xl text-base leading-relaxed text-paper/75 sm:text-lg">{summary}</p>}
          <div className="mt-8 flex flex-wrap gap-3">
            {(movie.playable || movie.trailerKey) && (
              <Link to={`/movies/${movie.id}?play=${movie.playable ? '1' : 'trailer'}`} onMouseEnter={prefetch} className="btn btn-lamp h-12 px-7 text-base">
                <Play aria-hidden="true" className="size-5 fill-night" /> {movie.playable ? t('movie.watch') : t('movie.watchTrailer')}
              </Link>
            )}
            <Link to={`/movies/${movie.id}`} viewTransition onMouseEnter={prefetch} className="btn btn-soft h-12 px-6 text-base backdrop-blur">
              <Info aria-hidden="true" className="size-5" /> {t('movie.details')}
            </Link>
            {details.data?.personal && (
              <WatchlistButton movieId={movie.id} inList={details.data.personal.inWatchlist} className="btn btn-quiet h-12 px-4 text-base" />
            )}
          </div>
        </div>
      </div>
      {rolling && (
        <button type="button" onClick={() => setPaused(!paused)} aria-label={paused ? t('player.play') : t('player.pause')}
          className="absolute bottom-6 right-6 grid size-11 place-items-center rounded-full bg-black/45 text-paper ring-1 ring-paper/20 backdrop-blur hover:bg-black/65">
          {paused ? <Play aria-hidden="true" className="size-4 fill-current" /> : <Pause aria-hidden="true" className="size-4 fill-current" />}
        </button>
      )}
    </section>
  );
}
