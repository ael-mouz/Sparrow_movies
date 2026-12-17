import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Armchair, ArrowLeft, Check, Link2, MessageCircle, Phone, Play, RefreshCw, Smile, Ticket as TicketIcon, Users, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import type { Socket } from 'socket.io-client';
import { useMe } from '../../auth/useAuth';
import { Avatar } from '../../components/Avatar';
import { SeatMap } from '../../components/cinema/SeatMap';
import { HALL, seatName, type SeatInfo } from '../../components/cinema/seats';
import { api } from '../../lib/api';
import { emit, openRoomSocket } from '../../lib/socket';
import type { ChatMessage, Playback, RoomDetails, Ticket } from '../../lib/types';
import { Player, type PlayerControl } from '../movie/Player';
import { CallPanel } from './CallPanel';
import { ChatPanel } from './ChatPanel';
import { TicketCard } from './TicketCard';

type Status = 'connecting' | 'live' | 'offline' | 'removed' | 'closed';
type Panel = 'chat' | 'people' | 'seats' | 'call' | 'ticket';
interface JoinAck {
  playback: Playback;
  tickets: Ticket[];
  messages: ChatMessage[];
  presence: { userId: string; username: string }[];
}

type Reaction = 'laugh' | 'love' | 'wow' | 'scared' | 'sad' | 'clap';
const REACTIONS: Reaction[] = ['laugh', 'love', 'wow', 'scared', 'sad', 'clap'];
const REACTION_GLYPH: Record<Reaction, string> = { laugh: '😂', love: '❤️', wow: '😮', scared: '😱', sad: '😢', clap: '👏' };

function useNow(every: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(id);
  }, [every]);
  return now;
}
const countdown = (ms: number) => {
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${d ? `${d}d ` : ''}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

const DRIFT_S = 3;

export function RoomPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const me = useMe().data;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const room = useQuery({ queryKey: ['room', id], queryFn: () => api<RoomDetails>(`/rooms/${encodeURIComponent(id)}`), retry: false });

  const [socket, setSocket] = useState<Socket | null>(null);
  const [status, setStatus] = useState<Status>('connecting');
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [blocked, setBlocked] = useState(false);
  const [seatError, setSeatError] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [tray, setTray] = useState(false);
  const [inCall, setInCall] = useState(false);
  const [idle, setIdle] = useState(false);
  const [toast, setToast] = useState<ChatMessage | null>(null);
  const idleTimer = useRef<number | undefined>(undefined);
  const toastTimer = useRef<number | undefined>(undefined);
  const [unread, setUnread] = useState(0);
  const [reactions, setReactions] = useState<{ id: number; kind: Reaction; x: number; name: string }[]>([]);
  const [filmPlaying, setFilmPlaying] = useState(false);
  const now = useNow(1000);
  const control = useRef<PlayerControl>(null);
  // the host's last command, and when we received it
  const target = useRef<{ playback: Playback; at: number } | null>(null);
  const panelRef = useRef<Panel | null>(null);
  const roomId = room.data?.id;
  const isHost = room.data?.isHost ?? false;

  useEffect(() => {
    panelRef.current = panel;
  }, [panel]);

  const wake = () => {
    setIdle(false);
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), 2600);
  };
  useEffect(() => () => {
    window.clearTimeout(idleTimer.current);
    window.clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    if (!roomId) return;
    const s = openRoomSocket();
    const join = async () => {
      const res = await emit<JoinAck>(s, 'join', { roomId });
      if (!res.ok) {
        setStatus('removed');
        return;
      }
      setStatus('live');
      setTickets(res.tickets);
      setMessages(res.messages);
      setOnline(new Set(res.presence.map((p) => p.userId)));
      target.current = { playback: res.playback, at: Date.now() };
      setFilmPlaying(!res.playback.paused);
    };
    s.on('connect', () => void join());
    s.on('disconnect', () => setStatus((x) => (x === 'live' ? 'offline' : x)));
    s.on('connect_error', () => setStatus((x) => (x === 'live' || x === 'connecting' ? 'offline' : x)));
    s.on('chat', (m: ChatMessage) => {
      setMessages((list) => [...list.slice(-199), m]);
      if (panelRef.current !== 'chat') {
        setUnread((n) => n + 1);
        setToast(m);
        window.clearTimeout(toastTimer.current);
        toastTimer.current = window.setTimeout(() => setToast(null), 4500);
      }
    });
    s.on('seats', (list: Ticket[]) => setTickets(list));
    s.on('react', (r: { kind: Reaction; username: string }) => {
      const id = Math.random();
      setReactions((list) => [...list.slice(-24), { id, kind: r.kind, x: 10 + Math.random() * 80, name: r.username }]);
      window.setTimeout(() => setReactions((list) => list.filter((x) => x.id !== id)), 2800);
    });
    s.on('presence', (list: { userId: string }[]) => setOnline(new Set(list.map((p) => p.userId))));
    s.on('playback', (p: Playback) => {
      target.current = { playback: p, at: Date.now() };
      setFilmPlaying(!p.paused);
    });
    s.on('removed', () => {
      setStatus('removed');
      s.close();
    });
    s.on('closed', () => {
      setStatus('closed');
      s.close();
    });
    setSocket(s);
    return () => {
      s.removeAllListeners();
      s.close();
      setSocket(null);
    };
  }, [roomId]);

  // guests follow the host: correct pause state and drift every second
  useEffect(() => {
    if (!roomId || isHost) return;
    const timer = window.setInterval(() => {
      const c = control.current;
      const goal = target.current;
      if (!c || !goal || blocked) return;
      const { position, paused } = goal.playback;
      const expected = paused ? position : position + (Date.now() - goal.at) / 1000;
      if (Math.abs(c.position() - expected) > DRIFT_S) c.seek(expected);
      if (paused && !c.isPaused()) c.pause();
      if (!paused && c.isPaused()) void c.play().then((ok) => setBlocked(!ok));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [roomId, isHost, blocked]);

  // the host repeats the playback state so late or drifting guests catch up
  useEffect(() => {
    if (!socket || !roomId || !isHost) return;
    const timer = window.setInterval(() => {
      const c = control.current;
      if (c && !c.isPaused()) void emit(socket, 'playback', { roomId, position: c.position(), paused: false });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [socket, roomId, isHost]);

  const allTickets = useMemo(() => tickets ?? room.data?.tickets ?? [], [tickets, room.data?.tickets]);
  const mine = allTickets.find((x) => x.user.id === me?.id);
  const seats = useMemo<SeatInfo[]>(() => {
    const taken = new Map(
      allTickets
        .filter((x) => x.seat)
        .map((x) => [`${x.seat!.row}-${x.seat!.col}`, { state: x.user.id === me?.id ? ('mine' as const) : ('taken' as const), label: `${seatName(x.seat!.row, x.seat!.col)} ${x.user.username}` }]),
    );
    return Array.from({ length: HALL.rows * HALL.cols }, (_, i) => {
      const row = Math.floor(i / HALL.cols);
      const col = i % HALL.cols;
      return { row, col, state: 'free' as const, ...taken.get(`${row}-${col}`) };
    });
  }, [allTickets, me?.id]);

  const names = useMemo(
    () => new Map(allTickets.filter((x) => x.seat && x.user.id !== me?.id).map((x) => [`${x.seat!.row}-${x.seat!.col}`, x.user.username])),
    [allTickets, me?.id],
  );

  if (room.isPending) return <div className="h-[calc(100dvh-4.5rem)] animate-pulse bg-paper/6" />;
  if (room.isError || status === 'removed' || status === 'closed') {
    const msg = status === 'closed' ? t('rooms.closed') : status === 'removed' ? t('rooms.removed') : t('rooms.notFound');
    return (
      <div className="m-auto flex flex-col items-center gap-5 p-6 text-center">
        <p className="max-w-md text-lg text-paper/85">{msg}</p>
        <Link to="/rooms" className="btn btn-lamp">{t('nav.rooms')}</Link>
      </div>
    );
  }
  const r = room.data;
  const startsIn = r.startsAt ? new Date(r.startsAt).getTime() - now : 0;
  const react = (kind: Reaction) => socket && void emit(socket, 'react', { roomId: r.id, kind });

  const takeSeat = async (s: SeatInfo) => {
    setSeatError(false);
    try {
      const ticket = await api<Ticket>(`/rooms/${r.id}/seat`, { method: 'PUT', body: JSON.stringify({ row: s.row, col: s.col }) });
      setTickets((list) => (list ?? r.tickets).map((x) => (x.user.id === ticket.user.id ? ticket : x)));
    } catch {
      setSeatError(true);
    }
  };
  const removeGuest = async (userId: string) => {
    await api(`/rooms/${r.id}/tickets/${userId}`, { method: 'DELETE' }).catch(() => undefined);
  };
  const leaveRoom = async () => {
    await api(`/rooms/${r.id}/tickets/${me!.id}`, { method: 'DELETE' }).catch(() => undefined);
    void qc.invalidateQueries({ queryKey: ['rooms'] });
    void navigate('/rooms');
  };
  const deleteRoom = async () => {
    await api(`/rooms/${r.id}`, { method: 'DELETE' }).catch(() => undefined);
    void qc.invalidateQueries({ queryKey: ['rooms'] });
    void navigate('/rooms');
  };

  const openPanel = (next: Panel) => {
    setPanel((cur) => (cur === next ? null : next));
    if (next === 'chat') setUnread(0);
  };
  const rail: { id: Panel; label: string; icon: typeof MessageCircle; badge?: number; dot?: boolean }[] = [
    { id: 'chat', label: t('rooms.chat'), icon: MessageCircle, badge: unread },
    { id: 'people', label: `${t('rooms.guests')} (${allTickets.length})`, icon: Users },
    { id: 'seats', label: t('rooms.seats'), icon: Armchair },
    { id: 'call', label: t('rooms.call'), icon: Phone, dot: inCall },
    ...(mine ? [{ id: 'ticket' as const, label: t('rooms.ticket'), icon: TicketIcon }] : []),
  ];
  const railBtn = 'relative grid size-11 place-items-center rounded-full backdrop-blur transition-colors sm:size-12';
  const chromeOn = !idle || panel !== null || !filmPlaying;

  return (
    <article
      onPointerMove={wake}
      onPointerDown={wake}
      className="relative h-[calc(100dvh-9.5rem)] min-h-[26rem] overflow-hidden bg-black md:h-[calc(100dvh-4.5rem)]"
    >
      <Player
        movieId={r.movie.id}
        userLanguage={me?.language ?? 'en'}
        seats={seats}
        viewer={mine?.seat ?? undefined}
        onSelectSeat={(s) => void takeSeat(s)}
        control={control}
        autoPlay={false}
        follow={!r.isHost}
        onPlayState={(p) => {
          if (r.isHost) setFilmPlaying(!p.paused);
          if (r.isHost && socket) void emit(socket, 'playback', { roomId: r.id, ...p });
        }}
        names={names}
        roomId={r.id}
        topLeft={
          <div className="flex min-w-0 items-center gap-3">
            <Link to="/rooms" className="grid size-10 shrink-0 place-items-center rounded-full bg-black/50 backdrop-blur hover:bg-black/70" aria-label={t('nav.rooms')}>
              <ArrowLeft aria-hidden="true" className="size-5" />
            </Link>
            <div className="min-w-0">
              <h1 className="truncate font-display text-lg leading-tight sm:text-xl">{r.name}</h1>
              <p className="flex flex-wrap items-center gap-x-3 text-[0.8125rem] text-paper/75">
                <Link to={`/movies/${r.movie.id}`} className="truncate hover:text-paper">{r.movie.title}</Link>
                <span role="status" className="flex items-center gap-1.5">
                  <span aria-hidden="true" className={`size-2 rounded-full ${status === 'live' ? 'bg-mint' : 'animate-pulse bg-haze'}`} />
                  {status === 'live' ? `${online.size} ${t('rooms.online')}` : status === 'offline' ? t('rooms.offline') : t('rooms.connecting')}
                </span>
              </p>
            </div>
          </div>
        }
        overlay={
          <div aria-live="off" className="pointer-events-none absolute inset-0 overflow-hidden">
            {reactions.map((x) => (
              <span key={x.id} className="absolute bottom-20 flex animate-[float-up_2.8s_ease-out_forwards] flex-col items-center" style={{ left: `${x.x}%`, ['--dx' as string]: `${(x.x - 50) / 3}px` }}>
                <span className="text-4xl">{REACTION_GLYPH[x.kind]}</span>
                <span className="rounded-full bg-black/50 px-2 text-[11px] text-paper/80">{x.name}</span>
              </span>
            ))}
          </div>
        }
      />

      {/* the countdown is printed on the screen itself until the film starts */}
      {startsIn > 0 && !filmPlaying && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="text-center">
            <p className="text-sm text-paper/70">{t('rooms.startsIn')}</p>
            <p className="mt-2 font-mono text-5xl tabular text-lamp drop-shadow-[0_0_30px_rgb(217_169_91/0.45)] sm:text-7xl">{countdown(startsIn)}</p>
            <p className="mt-3 text-sm text-paper/60">{r.isHost ? t('rooms.youHost') : t('rooms.host', { name: r.host.username })}</p>
          </div>
        </div>
      )}

      {blocked && (
        <div className="absolute inset-0 z-30 grid place-items-center bg-black/60 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-4 text-center">
            <p className="max-w-xs text-paper/85">{t('rooms.syncBlocked')}</p>
            <button type="button" onClick={() => void control.current?.play().then((ok) => setBlocked(!ok))} className="btn btn-lamp h-12 px-7 text-base">
              <Play aria-hidden="true" className="size-5 fill-night" /> {t('rooms.syncNow')}
            </button>
          </div>
        </div>
      )}

      {/* the latest message floats on the screen while the chat is closed */}
      {toast && panel !== 'chat' && (
        <button
          type="button"
          onClick={() => openPanel('chat')}
          className="absolute bottom-28 left-4 z-20 flex max-w-[min(22rem,calc(100%-6rem))] animate-[rise_.3s_var(--ease-out-soft)] items-start gap-2.5 rounded-2xl bg-black/65 p-3 text-left backdrop-blur sm:left-6"
        >
          <Avatar url={toast.user.avatarUrl} name={toast.user.username} size={28} />
          <span className="min-w-0">
            <span className="block text-xs text-haze">{toast.user.username}</span>
            <span className="line-clamp-2 text-sm text-paper">{toast.body}</span>
          </span>
        </button>
      )}

      {/* the rail: everything about the room sits over the screen and hides with the controls */}
      <nav
        aria-label={t('rooms.panels')}
        className={`absolute inset-x-0 bottom-24 z-20 flex justify-center gap-2 transition-opacity duration-300 sm:inset-x-auto sm:bottom-auto sm:right-5 sm:top-1/2 sm:-translate-y-1/2 sm:flex-col ${chromeOn ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      >
        {rail.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => openPanel(x.id)}
            aria-pressed={panel === x.id}
            aria-label={x.label}
            title={x.label}
            className={`${railBtn} ${panel === x.id ? 'bg-lamp text-night' : 'bg-black/55 text-paper hover:bg-black/75'}`}
          >
            <x.icon aria-hidden="true" className="size-5" />
            {!!x.badge && <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-lamp px-1 text-[11px] font-semibold text-night">{x.badge}</span>}
            {x.dot && <span aria-hidden="true" className="absolute right-0.5 top-0.5 size-3 rounded-full bg-mint ring-2 ring-black" />}
          </button>
        ))}
        <div className="relative">
          <button
            type="button"
            onClick={() => setTray(!tray)}
            aria-expanded={tray}
            aria-label={t('rooms.reactions')}
            title={t('rooms.reactions')}
            className={`${railBtn} ${tray ? 'bg-lamp text-night' : 'bg-black/55 text-paper hover:bg-black/75'}`}
          >
            <Smile aria-hidden="true" className="size-5" />
          </button>
          {tray && (
            <div role="group" aria-label={t('rooms.reactions')} className="absolute bottom-14 right-0 flex gap-1 rounded-full bg-black/65 p-1.5 backdrop-blur sm:bottom-auto sm:right-14 sm:top-1/2 sm:-translate-y-1/2">
              {REACTIONS.map((k) => (
                <button key={k} type="button" disabled={status !== 'live'} onClick={() => react(k)} aria-label={t(`rooms.react.${k}`)}
                  className="grid size-10 place-items-center rounded-full text-2xl transition hover:-translate-y-0.5 hover:bg-paper/12 active:scale-90 disabled:opacity-40">
                  <span aria-hidden="true">{REACTION_GLYPH[k]}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </nav>

      {/* the panel: a glass sheet over the screen, from the right on wide screens, from below on phones */}
      <aside
        aria-label={panel ? rail.find((x) => x.id === panel)?.label : undefined}
        aria-hidden={panel === null}
        inert={panel === null}
        className={`absolute inset-x-0 bottom-0 z-30 flex h-[62%] flex-col overflow-hidden rounded-t-3xl bg-night/85 ring-1 ring-line backdrop-blur-xl transition-transform duration-300 ease-[var(--ease-out-soft)] sm:inset-x-auto sm:bottom-24 sm:right-20 sm:top-20 sm:h-auto sm:w-[23rem] sm:rounded-3xl ${panel ? 'translate-y-0 sm:translate-x-0' : 'translate-y-full sm:translate-x-[calc(100%+6rem)] sm:translate-y-0'}`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <p className="font-display text-lg">{panel ? rail.find((x) => x.id === panel)?.label : ''}</p>
          <button type="button" onClick={() => setPanel(null)} aria-label={t('player.done')} className="grid size-10 place-items-center rounded-full text-haze hover:bg-paper/10 hover:text-paper">
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col">
          {panel === 'chat' && <ChatPanel socket={status === 'live' ? socket : null} roomId={r.id} messages={messages} meId={me?.id ?? ''} />}
          {panel === 'people' && (
            <div className="flex min-h-0 flex-1 flex-col">
              <ul className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
                {allTickets.map((x) => (
                  <li key={x.user.id} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-paper/4">
                    <span className="relative">
                      <Avatar url={x.user.avatarUrl} name={x.user.username} size={34} />
                      {online.has(x.user.id) && <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full bg-mint ring-2 ring-dusk" />}
                    </span>
                    <Link to={`/users/${x.user.id}`} className="min-w-0 flex-1 truncate text-sm font-semibold hover:underline">
                      {x.user.username}
                      {x.user.id === r.host.id && <span className="ml-2 font-normal text-haze">{t('rooms.hostBadge')}</span>}
                    </Link>
                    <span className="rounded-md bg-paper/8 px-2 py-0.5 font-mono text-xs text-paper/80">{x.seat ? seatName(x.seat.row, x.seat.col) : '–'}</span>
                    {r.isHost && x.user.id !== me?.id && (
                      <button type="button" onClick={() => void removeGuest(x.user.id)} className="btn btn-sm btn-quiet h-8 px-2.5 text-xs">
                        {t('rooms.remove')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center gap-2 border-t border-line p-4">
                {r.isHost && r.inviteCode && <InviteButton roomId={r.id} code={r.inviteCode} />}
                <span className="ml-auto">
                  {r.isHost ? (
                    <ConfirmButton label={t('rooms.delete')} confirm={t('rooms.confirmDelete')} onConfirm={() => void deleteRoom()} />
                  ) : (
                    <button type="button" onClick={() => void leaveRoom()} className="btn btn-sm btn-quiet">{t('rooms.leave')}</button>
                  )}
                </span>
              </div>
            </div>
          )}
          {panel === 'seats' && (
            <div className="flex flex-col gap-4 overflow-y-auto p-5">
              <SeatMap seats={seats} onSelect={(s) => void takeSeat(s)} />
              <p className={`text-sm ${seatError ? 'text-[#ff9db6]' : 'text-haze'}`}>{seatError ? t('rooms.seatTaken') : t('rooms.pickSeat')}</p>
            </div>
          )}
          {panel === 'ticket' && mine && (
            <div className="overflow-y-auto p-5">
              <TicketCard room={r} ticket={mine} />
            </div>
          )}
          {/* the call stays mounted when its panel is closed, so voices keep going */}
          <div className={panel === 'call' ? 'overflow-y-auto p-5' : 'pointer-events-none absolute h-0 overflow-hidden opacity-0'}>
            <CallPanel socket={status === 'live' ? socket : null} roomId={r.id} myName={me?.username ?? ''} onActive={setInCall} />
          </div>
        </div>
      </aside>
    </article>
  );
}

function InviteButton({ roomId, code }: { roomId: string; code: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/join/${code}`;
  const copy = () => {
    navigator.clipboard.writeText(url).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      },
      () => undefined,
    );
  };
  const renew = async () => {
    await api(`/rooms/${roomId}/invite`, { method: 'POST' }).catch(() => undefined);
    void qc.invalidateQueries({ queryKey: ['room', roomId] });
  };
  return (
    <div className="flex items-center gap-1">
      <button type="button" onClick={copy} className="btn btn-sm btn-lamp" title={url}>
        {copied ? <Check aria-hidden="true" className="size-4" /> : <Link2 aria-hidden="true" className="size-4" />}
        {copied ? t('rooms.copied') : t('rooms.copy')}
      </button>
      <button type="button" onClick={() => void renew()} title={t('rooms.newInviteHelp')} aria-label={t('rooms.newInvite')} className="btn btn-sm btn-quiet px-2.5">
        <RefreshCw className="size-4" />
      </button>
    </div>
  );
}

function ConfirmButton({ label, confirm, onConfirm }: { label: string; confirm: string; onConfirm: () => void }) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button type="button" onClick={() => setAsking(true)} className="btn btn-sm btn-quiet">{label}</button>
    );
  return (
    <div className="flex items-center gap-2 rounded-full bg-velvet/20 py-1 pl-4 pr-1 text-sm">
      <span>{confirm}</span>
      <button type="button" onClick={onConfirm} className="btn btn-sm h-8 bg-velvet text-paper">{label}</button>
      <button type="button" onClick={() => setAsking(false)} className="btn btn-sm btn-quiet h-8">{t('rooms.cancel')}</button>
    </div>
  );
}
