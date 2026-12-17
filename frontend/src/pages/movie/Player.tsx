import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import type { StreamInfo } from '../../lib/types';

const LANG_NAMES: Record<string, string> = { en: 'English', fr: 'Français', es: 'Español', de: 'Deutsch', it: 'Italiano', pt: 'Português', ar: 'العربية' };

function clock(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(sec).padStart(2, '0')}`;
}

/**
 * Plays a movie while the server downloads it. Native formats use the browser's own seeking;
 * converted ones restart the server-side conversion at the chosen time.
 */
export function Player({ movieId, userLanguage }: { movieId: string; userLanguage: string }) {
  const { t } = useTranslation();
  const video = useRef<HTMLVideoElement>(null);
  const [offset, setOffset] = useState(0);
  const [current, setCurrent] = useState(0);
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

  return (
    <div className="overflow-hidden rounded-2xl bg-black shadow-2xl shadow-black/60">
      <video
        ref={video}
        key={src}
        src={src}
        controls
        autoPlay
        playsInline
        preload="auto"
        className="aspect-video w-full bg-black"
        onTimeUpdate={(e) => setCurrent(offset + e.currentTarget.currentTime)}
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
      {transcoded && s.duration && (
        <div className="flex items-center gap-3 px-4 py-2 text-xs text-white/70">
          <span className="tabular-nums">{clock(current)}</span>
          <label htmlFor="seek" className="sr-only">{t('player.seek')}</label>
          <input
            id="seek"
            type="range"
            min={0}
            max={Math.floor(s.duration)}
            value={Math.floor(current)}
            onChange={(e) => {
              const to = Number(e.target.value);
              setOffset(to);
              setCurrent(to);
            }}
            className="flex-1 accent-curtain-light"
          />
          <span className="tabular-nums">{clock(s.duration)}</span>
        </div>
      )}
      <p className="px-4 pb-3 text-xs text-white/50">
        {t('player.status', { progress: s.progress, peers: s.peers })}
      </p>
    </div>
  );
}
