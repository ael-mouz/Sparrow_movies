import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { Hall2D } from '../../components/cinema/Hall2D';
import { HALL, type SeatInfo } from '../../components/cinema/seats';
import { api, mediaUrl } from '../../lib/api';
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

/** Lets a watch room drive the player. */
export interface PlayerControl {
  position(): number;
  isPaused(): boolean;
  seek(to: number): void;
  /** false when the browser blocked playback until the user interacts */
  play(): Promise<boolean>;
  pause(): void;
}

export interface PlayerProps {
  movieId: string;
  userLanguage: string;
  /** watch rooms pass their seats and the viewer's seat */
  seats?: SeatInfo[];
  viewer?: { row: number; col: number };
  onSelectSeat?: (s: SeatInfo) => void;
  extraControls?: ReactNode;
  autoPlay?: boolean;
  /** guests in a room follow the host: no seeking or pausing of their own */
  follow?: boolean;
  control?: Ref<PlayerControl>;
  /** play, pause and seeks made by this viewer */
  onPlayState?: (s: { position: number; paused: boolean }) => void;
}

/**
 * Plays a movie while the server downloads it, on a plain screen or inside a 2D or 3D cinema.
 * Native formats use the browser's own seeking; converted ones restart the server-side
 * conversion at the chosen time.
 */
export function Player({
  movieId,
  userLanguage,
  seats,
  viewer = { row: 4, col: 5 },
  onSelectSeat,
  extraControls,
  autoPlay = true,
  follow = false,
  control,
  onPlayState,
}: PlayerProps) {
  const { t } = useTranslation();
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const [view, setView] = useState<CinemaView>('2d');
  const [offset, setOffset] = useState(0);
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [nativeDuration, setNativeDuration] = useState<number | null>(null);
  const [wantPlay, setWantPlay] = useState(autoPlay);
  const [muted, setMuted] = useState(false);
  const info = useQuery({
    queryKey: ['stream', movieId],
    queryFn: () => api<StreamInfo>(`/stream/${movieId}/info`),
    staleTime: Infinity,
    retry: false,
  });
  const isTranscoded = info.data?.mode === 'transcode';

  const seekTo = (to: number) => {
    if (isTranscoded) {
      setOffset(to);
      setCurrent(to);
    } else if (videoRef.current) {
      videoRef.current.currentTime = to;
    }
  };
  useImperativeHandle(control, () => ({
    position: () => offset + (videoRef.current?.currentTime ?? 0),
    isPaused: () => videoRef.current?.paused ?? true,
    seek: seekTo,
    play: async () => {
      setWantPlay(true);
      const v = videoRef.current;
      if (!v) return true;
      return v.play().then(
        () => true,
        () => false,
      );
    },
    pause: () => {
      setWantPlay(false);
      videoRef.current?.pause();
    },
  }));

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
  const src = mediaUrl(`${s.videoUrl}${transcoded && offset ? `&start=${Math.floor(offset)}` : ''}`);
  const hallSeats = seats ?? defaultSeats(viewer);
  const in3d = view === '3d';

  const video = (
    <video
      ref={(el) => {
        videoRef.current = el;
        if (el !== videoEl) setVideoEl(el);
      }}
      key={src}
      src={src}
      controls={!in3d && !follow}
      muted={muted}
      autoPlay={wantPlay}
      playsInline
      crossOrigin="anonymous"
      preload="auto"
      className={in3d ? 'pointer-events-none absolute size-px opacity-0' : 'aspect-video w-full bg-black'}
      onTimeUpdate={(e) => setCurrent(offset + e.currentTarget.currentTime)}
      onLoadedMetadata={(e) => setNativeDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : null)}
      onPlay={(e) => {
        setPaused(false);
        onPlayState?.({ position: offset + e.currentTarget.currentTime, paused: false });
      }}
      onPause={(e) => {
        setPaused(true);
        // a paused event also fires when the element is replaced after a converted-stream seek
        if (e.currentTarget.isConnected) onPlayState?.({ position: offset + e.currentTarget.currentTime, paused: true });
      }}
      onSeeked={(e) => onPlayState?.({ position: offset + e.currentTarget.currentTime, paused: e.currentTarget.paused })}
    >
      {s.subtitles.map((sub) => (
        <track
          key={sub.language}
          kind="subtitles"
          src={mediaUrl(sub.url)}
          srcLang={sub.language}
          label={LANG_NAMES[sub.language] ?? sub.language}
          default={sub.language === userLanguage && sub.language !== 'en'}
        />
      ))}
    </video>
  );

  const seek = (to: number) => {
    seekTo(to);
    if (transcoded) onPlayState?.({ position: to, paused: !!videoRef.current?.paused });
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
            <Hall3D video={videoEl} seats={hallSeats} viewer={viewer} onSelectSeat={onSelectSeat} />
          </Suspense>
          <p className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/50 px-3 py-1 text-xs text-white/70">{t('player.drag')}</p>
        </div>
      )}
      <Hall2D seats={hallSeats} decorated={view === '2d'} onSelectSeat={onSelectSeat}>
        {video}
      </Hall2D>

      {!follow && (in3d || transcoded) && (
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
      {follow && (
        <div className="glass flex items-center gap-3 rounded-full px-4 py-2 text-xs text-white/70">
          <span aria-hidden="true">{paused ? '❚❚' : '▶'}</span>
          <span className="tabular-nums">{clock(current)}</span>
          <span className="flex-1">{t('player.followHost')}</span>
          <button
            type="button"
            aria-pressed={muted}
            onClick={() => {
              if (videoRef.current) videoRef.current.muted = !muted;
              setMuted(!muted);
            }}
            className="rounded-full px-3 py-1 hover:bg-white/10"
          >
            {muted ? t('player.unmute') : t('player.mute')}
          </button>
        </div>
      )}
      <p className="text-xs text-white/50">{t('player.status', { progress: s.progress, peers: s.peers })}</p>
    </div>
  );
}
