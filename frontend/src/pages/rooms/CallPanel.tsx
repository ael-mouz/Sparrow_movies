import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { Socket } from 'socket.io-client';
import { useCall } from './useCall';

function Tile({ stream, name, muted }: { stream: MediaStream | null; name: string; muted?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
  }, [stream]);
  const hasVideo = Boolean(stream?.getVideoTracks().length);
  return (
    <figure className="relative aspect-video overflow-hidden rounded-xl bg-black/60">
      <video ref={ref} autoPlay playsInline muted={muted} className={hasVideo ? 'size-full object-cover' : 'size-0'} />
      {!hasVideo && <span className="absolute inset-0 grid place-items-center text-2xl font-semibold uppercase">{name.slice(0, 1)}</span>}
      <figcaption className="absolute bottom-1 left-2 rounded bg-black/60 px-1.5 text-[11px]">{name}</figcaption>
    </figure>
  );
}

export function CallPanel({ socket, roomId, myName }: { socket: Socket | null; roomId: string; myName: string }) {
  const { t } = useTranslation();
  const call = useCall(socket, roomId);
  const btn = 'rounded-full px-4 py-1.5 text-sm';
  return (
    <section className="glass flex flex-col gap-3 p-4" aria-labelledby="call-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="call-title" className="font-semibold">{t('rooms.call')}</h2>
        {call.local ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={!call.mic} onClick={call.toggleMic} className={`${btn} hover:bg-white/10`}>
              {call.mic ? t('rooms.micOff') : t('rooms.micOn')}
            </button>
            {call.hasVideo && (
              <button type="button" aria-pressed={!call.cam} onClick={call.toggleCam} className={`${btn} hover:bg-white/10`}>
                {call.cam ? t('rooms.camOff') : t('rooms.camOn')}
              </button>
            )}
            <button type="button" onClick={call.leave} className={`${btn} bg-curtain font-medium hover:bg-curtain-light`}>{t('rooms.leaveCall')}</button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!socket} onClick={() => void call.join(false)} className={`${btn} bg-curtain font-medium hover:bg-curtain-light disabled:opacity-50`}>
              🎙 {t('rooms.joinVoice')}
            </button>
            <button type="button" disabled={!socket} onClick={() => void call.join(true)} className={`${btn} hover:bg-white/10 disabled:opacity-50`}>
              🎥 {t('rooms.joinVideo')}
            </button>
          </div>
        )}
      </div>
      {call.error && <p className="text-xs text-pink-300">{t(`rooms.${call.error}`)}</p>}
      {call.local && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          <Tile stream={call.local} name={`${myName} (${t('rooms.you')})`} muted />
          {call.peers.map((p) => (
            <Tile key={p.socketId} stream={p.stream} name={p.username || '…'} />
          ))}
        </div>
      )}
      {call.local && call.peers.length === 0 && <p className="text-xs text-white/50">{t('rooms.callEmpty')}</p>}
    </section>
  );
}
