import { Info, Play, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { MovieCard } from '../lib/types';
import { Cover, Rating } from './Poster';

const YT_ORIGIN = 'https://www.youtube-nocookie.com';

/**
 * A YouTube trailer with none of YouTube's chrome: the still stays on top until the player reports
 * that the film is actually moving, and the frame is cropped past the title bar and logo.
 */
export function CleanTrailer({ trailerKey, still, muted, cover = false, start = 6, className = '' }: {
  trailerKey: string;
  still: string | null;
  muted: boolean;
  /** fill a box of any shape, like a full-screen hero, instead of a 16:9 card */
  cover?: boolean;
  start?: number;
  className?: string;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== YT_ORIGIN || e.source !== frame.current?.contentWindow || typeof e.data !== 'string') return;
      try {
        const data = JSON.parse(e.data) as { event?: string; info?: { playerState?: number; currentTime?: number } };
        if (data.info?.playerState === 1 && (data.info.currentTime ?? 0) > 0.4) setPlaying(true);
      } catch {
        /* not a player message */
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: muted ? 'mute' : 'unMute', args: [] }), YT_ORIGIN);
  }, [muted]);

  const listen = () => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: trailerKey }), YT_ORIGIN);
  const origin = typeof window !== 'undefined' ? encodeURIComponent(window.location.origin) : '';
  return (
    <div className={`relative overflow-hidden bg-black ${className}`}>
      <iframe
        ref={frame}
        title=""
        aria-hidden="true"
        tabIndex={-1}
        onLoad={listen}
        src={`${YT_ORIGIN}/embed/${trailerKey}?autoplay=1&mute=1&controls=0&disablekb=1&fs=0&iv_load_policy=3&modestbranding=1&playsinline=1&rel=0&loop=1&playlist=${trailerKey}&start=${start}&enablejsapi=1&origin=${origin}`}
        allow="autoplay; encrypted-media"
        // 16:9 frame grown past the edges so the title bar and the logo fall outside the crop
        className={`pointer-events-none absolute left-1/2 top-1/2 aspect-video -translate-x-1/2 -translate-y-1/2 border-0 ${cover ? 'min-h-[135%] min-w-[135%]' : 'w-[135%]'}`}
      />
      <div aria-hidden="true" className={`absolute inset-0 transition-opacity duration-700 ${playing ? 'opacity-0' : 'opacity-100'}`}>
        {still && <img src={still} alt="" className="size-full object-cover object-[50%_30%]" />}
      </div>
    </div>
  );
}

/**
 * The card that grows out of a poster when the pointer rests on it: a wide trailer, the film's
 * facts and the two things you'd do next. Drawn above the page so rows never clip it.
 */
export function PreviewCard({ movie, anchor, onEnter, onLeave }: { movie: MovieCard; anchor: DOMRect; onEnter: () => void; onLeave: () => void }) {
  const { t } = useTranslation();
  const [muted, setMuted] = useState(true);
  const width = Math.min(Math.max(anchor.width * 1.9, 320), 420, window.innerWidth - 32);
  const left = Math.min(Math.max(anchor.left + anchor.width / 2 - width / 2, 16), window.innerWidth - width - 16);
  const top = Math.max(anchor.top - 24, 76);
  const still = movie.backdropUrl ?? movie.coverUrl;

  return createPortal(
    <div
      role="dialog"
      aria-label={movie.title}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      style={{ left, top, width }}
      className="fixed z-40 origin-center animate-[preview-in_.22s_cubic-bezier(.2,.8,.2,1)] overflow-hidden rounded-2xl bg-dusk shadow-2xl shadow-black/70 ring-1 ring-line"
    >
      <Link to={`/movies/${movie.id}`} viewTransition className="block" tabIndex={-1}>
        {movie.trailerKey ? (
          <CleanTrailer trailerKey={movie.trailerKey} still={still} muted={muted} className="aspect-video" />
        ) : (
          <Cover url={still} title={movie.title} className="aspect-video w-full" />
        )}
      </Link>
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-2">
          <Link to={`/movies/${movie.id}`} viewTransition className="btn btn-lamp btn-sm">
            {movie.playable ? <Play aria-hidden="true" className="size-4 fill-current" /> : <Info aria-hidden="true" className="size-4" />}
            {movie.playable ? t('library.watchNow') : t('library.moreInfo')}
          </Link>
          {movie.trailerKey && (
            <button
              type="button"
              onClick={() => setMuted(!muted)}
              aria-label={muted ? t('library.unmute') : t('library.mute')}
              className="ml-auto grid size-10 place-items-center rounded-full ring-1 ring-line text-haze hover:text-paper"
            >
              {muted ? <VolumeX aria-hidden="true" className="size-4" /> : <Volume2 aria-hidden="true" className="size-4" />}
            </button>
          )}
        </div>
        <div>
          <p className="font-display text-lg leading-tight text-paper">{movie.title}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-haze">
            <span className="font-mono">{movie.releaseDate ?? movie.year ?? t('library.unknownYear')}</span>
            <Rating value={movie.rating} />
            {movie.playable && <span className="text-lamp">{t('library.fullFilm')}</span>}
          </p>
          {movie.genres.length > 0 && <p className="mt-1.5 truncate text-[0.8125rem] text-paper/75">{movie.genres.slice(0, 3).join(' / ')}</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
