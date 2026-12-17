import { Mic, MicOff, PhoneOff, Video, VideoOff } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { Socket } from 'socket.io-client';
import { Avatar } from '../../components/Avatar';
import { useCall } from './useCall';

function Tile({ stream, name, muted }: { stream: MediaStream | null; name: string; muted?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
  }, [stream]);
  const hasVideo = Boolean(stream?.getVideoTracks().length);
  return (
    <figure className="relative aspect-video w-[calc(50%-0.25rem)] overflow-hidden rounded-xl bg-plum">
      <video ref={ref} autoPlay playsInline muted={muted} className={hasVideo ? 'size-full object-cover' : 'size-0'} />
      {!hasVideo && (
        <span className="absolute inset-0 grid place-items-center">
          <Avatar url={null} name={name} size={40} />
        </span>
      )}
      <figcaption className="absolute bottom-1.5 left-1.5 max-w-[90%] truncate rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold">{name}</figcaption>
    </figure>
  );
}

/** Voice and video with the others in the room. Stays mounted while hidden so a call keeps going. */
export function CallPanel({ socket, roomId, myName, onActive }: { socket: Socket | null; roomId: string; myName: string; onActive?: (inCall: boolean) => void }) {
  const { t } = useTranslation();
  const call = useCall(socket, roomId);
  const inCall = Boolean(call.local);
  useEffect(() => onActive?.(inCall), [inCall, onActive]);
  const round = 'grid size-10 place-items-center rounded-full transition-colors';
  return (
    <section className="flex flex-col gap-3" aria-label={t('rooms.call')}>
      <div className="flex flex-wrap items-center gap-2">
        {call.local ? (
          <>
            <button type="button" aria-pressed={!call.mic} onClick={call.toggleMic} aria-label={call.mic ? t('rooms.micOff') : t('rooms.micOn')} className={`${round} ${call.mic ? 'bg-paper/10 hover:bg-paper/15' : 'bg-velvet'}`}>
              {call.mic ? <Mic className="size-4" /> : <MicOff className="size-4" />}
            </button>
            {call.hasVideo && (
              <button type="button" aria-pressed={!call.cam} onClick={call.toggleCam} aria-label={call.cam ? t('rooms.camOff') : t('rooms.camOn')} className={`${round} ${call.cam ? 'bg-paper/10 hover:bg-paper/15' : 'bg-velvet'}`}>
                {call.cam ? <Video className="size-4" /> : <VideoOff className="size-4" />}
              </button>
            )}
            <button type="button" onClick={call.leave} className="btn btn-sm bg-velvet text-paper hover:bg-[#c94a70]">
              <PhoneOff aria-hidden="true" className="size-4" /> {t('rooms.leaveCall')}
            </button>
            {call.peers.length === 0 && <p className="ml-1 text-sm text-haze">{t('rooms.callEmpty')}</p>}
          </>
        ) : (
          <>
            <button type="button" disabled={!socket} onClick={() => void call.join(false)} className="btn btn-sm btn-soft">
              <Mic aria-hidden="true" className="size-4" /> {t('rooms.joinVoice')}
            </button>
            <button type="button" disabled={!socket} onClick={() => void call.join(true)} className="btn btn-sm btn-soft">
              <Video aria-hidden="true" className="size-4" /> {t('rooms.joinVideo')}
            </button>
          </>
        )}
      </div>
      {call.error && <p className="text-sm text-[#ff9db6]">{t(`rooms.${call.error}`)}</p>}
      {call.local && (
        <div className="flex flex-wrap gap-2">
          <Tile stream={call.local} name={`${myName} (${t('rooms.you')})`} muted />
          {call.peers.map((p) => (
            <Tile key={p.socketId} stream={p.stream} name={p.username || '…'} />
          ))}
        </div>
      )}
    </section>
  );
}
