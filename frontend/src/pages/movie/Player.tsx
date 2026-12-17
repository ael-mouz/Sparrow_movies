import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Hall2D } from '../../components/cinema/Hall2D';
import { HALL, type SeatInfo } from '../../components/cinema/seats';
import { api } from '../../lib/api';
import type { StreamInfo } from '../../lib/types';

const Hall3D = lazy(() => import('../../components/cinema/Hall3D'));

const LANG_NAMES: Record<string, string> = { en: 'English', fr: 'Français', es: 'Español', de: 'Deutsch', it: 'Italiano', pt: 'Português', ar: 'العربية' };
export type CinemaView = 'screen' | '2d' | '3d';

function clock(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(sec).padStart(2, '0')}`;
}

const defaultSeats = (viewer: { row: number; col: number }): SeatInfo[] =>
  Array.from({ length: HALL.rows * HALL.cols }, (_, i) => {
    const row = Math.floor(i / HALL.cols);
    const col = i % HALL.cols;
    return { row, col, state: row === viewer.row && col === viewer.col ? 'mine' : 'free' };
  });

export interface PlayerProps {
  movieId: string;
  userLanguage: string;
  /** watch rooms pass their seats and the viewer's seat */
  seats?: SeatInfo[];
  viewer?: { row: number; col: number };
  onVideo?: (el: HTMLVideoElement | null) => void;
  extraControls?: ReactNode;
}

/**
 * Plays a movie while the server downloads it, on a plain screen or inside a 2D or 3D cinema.
 * Native formats use the browser's own seeking; converted ones restart the server-side
 * conversion at the chosen time.
 */
export function Player({ movieId, userLanguage, seats, viewer = { row: 4, col: 5 }, onVideo, extraControls }: PlayerProps) {
  const { t } = useTranslation();
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const [view, setView] = useState<CinemaView>('2d');
  const [offset, setOffset] = useState(0);
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [nativeDuration, setNativeDuration] = useState<number | null>(null);
  const info = useQuery({
    queryKey: ['stream', movieId],
    queryFn: () => api<StreamInfo>(`/stream/${movieId}/info`),
    staleTime: Infinity,
    retry: false,
  });

  if (info.isPending) {
    return (
      <div className="grid aspect-video place-items-center rounded-2xl bg-black/70">
        <p className="animate-pulse text-white/70">{t('player.preparing')}</p>
      </div>
    );
  }
  if (info.isError) {
    return <div className="grid aspect-video place-items-center rounded-2xl bg-black/70 p-6 text-center text-white/70">{t('player.unavailable')}</div>;
  }

  const s = info.data;
  const transcoded = s.mode === 'transcode';
  const src = `/api/stream/${movieId}/video${transcoded && offset ? `?start=${Math.floor(offset)}` : ''}`;
  const hallSeats = seats ?? defaultSeats(viewer);
  const in3d = view === '3d';

  const video = (
    <video
      ref={(el) => {
        videoRef.current = el;
        if (el !== videoEl) {
          setVideoEl(el);
          onVideo?.(el);
        }
      }}
      key={src}
      src={src}
      controls={!in3d}
      autoPlay
      playsInline
      crossOrigin="use-credentials"
      preload="auto"
      className={in3d ? 'pointer-events-none absolute size-px opacity-0' : 'aspect-video w-full bg-black'}
      onTimeUpdate={(e) => setCurrent(offset + e.currentTarget.currentTime)}
      onLoadedMetadata={(e) => setNativeDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : null)}
      onPlay={() => setPaused(false)}
      onPause={() => setPaused(true)}
    >
      {s.subtitles.map((sub) => (
        <track
          key={sub.language}
          kind="subtitles"
          src={sub.url}
          srcLang={sub.language}
          label={LANG_NAMES[sub.language] ?? sub.language}
          default={sub.language === userLanguage && sub.language !== 'en'}
        />
      ))}
    </video>
  );

  const seek = (to: number) => {
    if (transcoded) {
      setOffset(to);
      setCurrent(to);
    } else if (videoRef.current) {
      videoRef.current.currentTime = to;
    }
  };
  const duration = transcoded ? s.duration : nativeDuration;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="radiogroup" aria-label={t('player.view')} className="glass inline-flex rounded-full p-1 text-sm">
          {(['screen', '2d', '3d'] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={view === v}
              onClick={() => setView(v)}
              className={`rounded-full px-4 py-1.5 ${view === v ? 'bg-curtain text-white' : 'text-white/70 hover:text-white'}`}
            >
              {t(`player.views.${v}`)}
            </button>
          ))}
        </div>
        {extraControls}
      </div>

      {in3d && (
        <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
          <Suspense fallback={<p className="grid h-full place-items-center text-white/60">{t('player.loading3d')}</p>}>
            <Hall3D video={videoEl} seats={hallSeats} viewer={viewer} />
          </Suspense>
          <p className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/50 px-3 py-1 text-xs text-white/70">{t('player.drag')}</p>
        </div>
      )}
      <Hall2D seats={hallSeats} decorated={view === '2d'}>
        {video}
      </Hall2D>

      {(in3d || transcoded) && (
        <div className="glass flex items-center gap-3 rounded-full px-4 py-2 text-xs text-white/70">
          {in3d && (
            <button type="button" onClick={() => (paused ? void videoRef.current?.play() : videoRef.current?.pause())} className="text-base text-white" aria-label={paused ? t('player.play') : t('player.pause')}>
              {paused ? '▶' : '❚❚'}
            </button>
          )}
          <span className="tabular-nums">{clock(current)}</span>
          <label htmlFor="seek" className="sr-only">{t('player.seek')}</label>
          <input
            id="seek"
            type="range"
            min={0}
            max={Math.max(1, Math.floor(duration ?? 0))}
            value={Math.floor(current)}
            disabled={!duration}
            onChange={(e) => seek(Number(e.target.value))}
            className="flex-1 accent-curtain-light"
          />
          <span className="tabular-nums">{duration ? clock(duration) : '--:--'}</span>
        </div>
      )}
      <p className="text-xs text-white/50">{t('player.status', { progress: s.progress, peers: s.peers })}</p>
    </div>
  );
}
