import { useQuery } from '@tanstack/react-query';
import { Armchair, Maximize, Minimize, Monitor, Pause, Play, Subtitles, Volume2, VolumeX } from 'lucide-react';
import { lazy, Suspense, useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { soloSeats, type SeatInfo } from '../../components/cinema/seats';
import { api, mediaUrl } from '../../lib/api';
import type { StreamInfo } from '../../lib/types';

const Hall3D = lazy(() => import('../../components/cinema/Hall3D'));

const LANG_NAMES: Record<string, string> = { en: 'English', fr: 'Français', es: 'Español', de: 'Deutsch', it: 'Italiano', pt: 'Português', ar: 'العربية' };
export type CinemaView = 'screen' | '3d';

function clock(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(sec).padStart(2, '0')}`;
}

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
  /** shown at the top left of the stage (a back button, the title) */
  topLeft?: ReactNode;
  autoPlay?: boolean;
  /** guests in a room follow the host: no seeking or pausing of their own */
  follow?: boolean;
  control?: Ref<PlayerControl>;
  /** play, pause and seeks made by this viewer */
  onPlayState?: (s: { position: number; paused: boolean }) => void;
}

/**
 * Plays a film while the server downloads it, either as the picture alone or from a seat
 * inside a 3D auditorium. The stage fills its parent. Native formats seek in the browser;
 * converted ones restart the server-side conversion at the chosen time.
 */
export function Player({
  movieId,
  userLanguage,
  seats,
  viewer = { row: 4, col: 5 },
  onSelectSeat,
  topLeft,
  autoPlay = true,
  follow = false,
  control,
  onPlayState,
}: PlayerProps) {
  const { t } = useTranslation();
  const stage = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const [view, setView] = useState<CinemaView>('screen');
  const [offset, setOffset] = useState(0);
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(true);
  const [waiting, setWaiting] = useState(true);
  const [nativeDuration, setNativeDuration] = useState<number | null>(null);
  const [wantPlay, setWantPlay] = useState(autoPlay);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [idle, setIdle] = useState(false);
  const [cue, setCue] = useState('');
  const info = useQuery({
    queryKey: ['stream', movieId],
    queryFn: () => api<StreamInfo>(`/stream/${movieId}/info`),
    staleTime: Infinity,
    retry: false,
  });
  const s = info.data;
  const transcoded = s?.mode === 'transcode';
  const [subLang, setSubLang] = useState<string | null>(null);
  const subtitleLangs = s?.subtitles.map((x) => x.language) ?? [];
  // the viewer's own language by default, when it isn't English
  const activeSub = subLang ?? (userLanguage !== 'en' && subtitleLangs.includes(userLanguage) ? userLanguage : 'off');

  const seekTo = (to: number) => {
    if (transcoded) {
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

  // subtitles are drawn by us, so they look the same on the flat screen and in the hall
  useEffect(() => {
    const v = videoEl;
    if (!v) return;
    const tracks = Array.from(v.textTracks);
    const onCue = (e: Event) => {
      const track = e.target as TextTrack;
      const text = Array.from(track.activeCues ?? [])
        .map((c) => (c as VTTCue).text)
        .join('\n');
      setCue(text.replace(/<[^>]+>/g, ''));
    };
    for (const tr of tracks) {
      tr.mode = tr.language === activeSub ? 'hidden' : 'disabled';
      tr.addEventListener('cuechange', onCue);
    }
    return () => tracks.forEach((tr) => tr.removeEventListener('cuechange', onCue));
  }, [videoEl, activeSub, s]);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === stage.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // controls fade out while the film plays and the pointer rests
  const idleTimer = useRef<number | undefined>(undefined);
  const wake = () => {
    setIdle(false);
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), 2600);
  };
  useEffect(() => () => window.clearTimeout(idleTimer.current), []);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v || follow) return;
    if (v.paused) void v.play().catch(() => undefined);
    else v.pause();
  };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stage.current?.requestFullscreen().catch(() => undefined);
  };
  const toggleMute = () => {
    if (videoRef.current) videoRef.current.muted = !muted;
    setMuted(!muted);
  };
  const cycleSubs = () => {
    const order = ['off', ...subtitleLangs];
    setSubLang(order[(order.indexOf(activeSub) + 1) % order.length]!);
  };
  const duration = transcoded ? (s?.duration ?? null) : nativeDuration;
  const seek = (to: number) => {
    seekTo(to);
    if (transcoded) onPlayState?.({ position: to, paused: !!videoRef.current?.paused });
  };

  const onKey = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key === ' ' || e.key === 'k') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'f') toggleFullscreen();
    else if (e.key === 'm') toggleMute();
    else if (!follow && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && duration) {
      e.preventDefault();
      seek(Math.max(0, Math.min(duration - 1, current + (e.key === 'ArrowRight' ? 10 : -10))));
    }
    wake();
  };

  const in3d = view === '3d';
  const showChrome = !idle || paused;
  const src = s ? mediaUrl(`${s.videoUrl}${transcoded && offset ? `&start=${Math.floor(offset)}` : ''}`) : '';
  const iconBtn = 'grid size-10 place-items-center rounded-full text-paper/90 transition-colors hover:bg-paper/12 hover:text-paper';

  return (
    <div
      ref={stage}
      tabIndex={-1}
      onKeyDown={onKey}
      onPointerMove={wake}
      className={`relative size-full overflow-hidden bg-black outline-none ${showChrome ? '' : 'cursor-none'}`}
    >
      {s && (
        <video
          ref={(el) => {
            videoRef.current = el;
            if (el !== videoEl) setVideoEl(el);
          }}
          key={src}
          src={src}
          muted={muted}
          autoPlay={wantPlay}
          playsInline
          crossOrigin="anonymous"
          preload="auto"
          onClick={togglePlay}
          className={in3d ? 'pointer-events-none absolute size-px opacity-0' : 'absolute inset-0 size-full object-contain'}
          onTimeUpdate={(e) => setCurrent(offset + e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setNativeDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : null)}
          onWaiting={() => setWaiting(true)}
          onPlaying={() => setWaiting(false)}
          onCanPlay={() => setWaiting(false)}
          onPlay={(e) => {
            setPaused(false);
            wake();
            onPlayState?.({ position: offset + e.currentTarget.currentTime, paused: false });
          }}
          onPause={(e) => {
            setPaused(true);
            // a pause also fires when the element is replaced after a converted-stream seek
            if (e.currentTarget.isConnected) onPlayState?.({ position: offset + e.currentTarget.currentTime, paused: true });
          }}
          onSeeked={(e) => onPlayState?.({ position: offset + e.currentTarget.currentTime, paused: e.currentTarget.paused })}
        >
          {s.subtitles.map((sub) => (
            <track key={sub.language} kind="subtitles" src={mediaUrl(sub.url)} srcLang={sub.language} label={LANG_NAMES[sub.language] ?? sub.language} />
          ))}
        </video>
      )}

      {in3d && (
        <div className="absolute inset-0">
          <Suspense fallback={<p className="grid h-full place-items-center text-haze">{t('player.loading3d')}</p>}>
            <Hall3D video={videoEl} seats={seats ?? soloSeats(viewer)} viewer={viewer} onSelectSeat={onSelectSeat} />
          </Suspense>
        </div>
      )}

      {(info.isPending || (s && waiting && !paused) || (s && waiting && current === 0)) && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="flex flex-col items-center gap-3 rounded-2xl bg-black/50 px-6 py-5 text-center backdrop-blur">
            <span aria-hidden="true" className="size-8 animate-spin rounded-full border-2 border-paper/20 border-t-lamp" />
            <p className="text-sm text-paper/80">{s ? t('player.buffering', { progress: s.progress }) : t('player.preparing')}</p>
          </div>
        </div>
      )}
      {info.isError && <p className="absolute inset-0 grid place-items-center p-6 text-center text-haze">{t('player.unavailable')}</p>}

      {cue && activeSub !== 'off' && (
        <p className={`pointer-events-none absolute inset-x-0 px-6 text-center transition-[bottom] duration-300 ${showChrome ? 'bottom-24' : 'bottom-10'}`}>
          <span className="whitespace-pre-line rounded-md bg-black/70 px-3 py-1 text-lg font-semibold leading-relaxed text-white [box-decoration-break:clone] sm:text-2xl">{cue}</span>
        </p>
      )}

      {/* top: way back, and how to watch */}
      <div className={`absolute inset-x-0 top-0 flex items-start justify-between gap-3 bg-gradient-to-b from-black/80 to-transparent p-4 pb-12 transition-opacity duration-300 sm:p-5 ${showChrome ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
        <div className="min-w-0">{topLeft}</div>
        <div role="radiogroup" aria-label={t('player.view')} className="flex shrink-0 rounded-full bg-black/50 p-1 text-sm font-semibold backdrop-blur">
          {([['screen', Monitor], ['3d', Armchair]] as const).map(([v, Icon]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={view === v}
              onClick={() => setView(v)}
              className={`flex items-center gap-2 rounded-full px-3.5 py-1.5 transition-colors ${view === v ? 'bg-paper text-night' : 'text-paper/75 hover:text-paper'}`}
            >
              <Icon aria-hidden="true" className="size-4" />
              <span className="hidden sm:inline">{t(`player.views.${v}`)}</span>
            </button>
          ))}
        </div>
      </div>
      {in3d && showChrome && (
        <p className="pointer-events-none absolute left-1/2 top-20 -translate-x-1/2 rounded-full bg-black/50 px-3.5 py-1.5 text-xs text-paper/80 backdrop-blur">
          {onSelectSeat ? t('player.dragOrSeat') : t('player.drag')}
        </p>
      )}

      {/* bottom: transport */}
      {s && (
        <div className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-3 pb-3 pt-14 transition-opacity duration-300 sm:px-5 sm:pb-4 ${showChrome ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
          {!follow && (
            <div className="flex items-center gap-3 px-1">
              <label htmlFor={`seek-${movieId}`} className="sr-only">{t('player.seek')}</label>
              <input
                id={`seek-${movieId}`}
                type="range"
                min={0}
                max={Math.max(1, Math.floor(duration ?? 0))}
                value={Math.floor(current)}
                disabled={!duration}
                onChange={(e) => seek(Number(e.target.value))}
                className="h-1 flex-1 cursor-pointer accent-lamp"
                style={{ accentColor: 'var(--color-lamp)' }}
              />
            </div>
          )}
          <div className="mt-1 flex items-center gap-1">
            {follow ? (
              <span className="grid size-10 place-items-center text-paper/70" aria-hidden="true">
                {paused ? <Pause className="size-5" /> : <Play className="size-5" />}
              </span>
            ) : (
              <button type="button" onClick={togglePlay} className={iconBtn} aria-label={paused ? t('player.play') : t('player.pause')}>
                {paused ? <Play className="size-5 fill-current" /> : <Pause className="size-5 fill-current" />}
              </button>
            )}
            <button type="button" onClick={toggleMute} className={iconBtn} aria-label={muted ? t('player.unmute') : t('player.mute')} aria-pressed={muted}>
              {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
            </button>
            <span className="px-2 text-sm tabular-nums text-paper/80">
              {clock(current)} <span className="text-paper/40">/ {duration ? clock(duration) : '--:--'}</span>
            </span>
            {follow && <span className="truncate px-2 text-sm text-paper/60">{t('player.followHost')}</span>}
            <span className="flex-1" />
            <span className="hidden px-2 text-xs text-paper/45 md:inline">{t('player.status', { progress: s.progress, peers: s.peers })}</span>
            {subtitleLangs.length > 0 && (
              <button type="button" onClick={cycleSubs} className={`${iconBtn} w-auto gap-1.5 px-3 text-xs font-bold`} aria-label={t('player.subtitles')}>
                <Subtitles className="size-5" />
                {activeSub === 'off' ? t('player.off') : activeSub.toUpperCase()}
              </button>
            )}
            <button type="button" onClick={toggleFullscreen} className={iconBtn} aria-label={fullscreen ? t('player.exitFullscreen') : t('player.fullscreen')}>
              {fullscreen ? <Minimize className="size-5" /> : <Maximize className="size-5" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
