import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import type { Socket } from 'socket.io-client';
import { useMe } from '../../auth/useAuth';
import { Avatar } from '../../components/Avatar';
import { seatName, type SeatInfo } from '../../components/cinema/seats';
import { api } from '../../lib/api';
import { emit, openRoomSocket } from '../../lib/socket';
import type { ChatMessage, Playback, RoomDetails, Ticket } from '../../lib/types';
import { Player, type PlayerControl } from '../movie/Player';
import { CallPanel } from './CallPanel';
import { ChatPanel } from './ChatPanel';
import { TicketCard } from './TicketCard';

type Status = 'connecting' | 'live' | 'offline' | 'removed' | 'closed';
interface JoinAck {
  playback: Playback;
  tickets: Ticket[];
  messages: ChatMessage[];
  presence: { userId: string; username: string }[];
}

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
  const control = useRef<PlayerControl>(null);
  // the host's last command, and when we received it
  const target = useRef<{ playback: Playback; at: number } | null>(null);
  const roomId = room.data?.id;
  const isHost = room.data?.isHost ?? false;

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
    };
    s.on('connect', () => void join());
    s.on('disconnect', () => setStatus((x) => (x === 'live' ? 'offline' : x)));
    s.on('connect_error', () => setStatus((x) => (x === 'live' || x === 'connecting' ? 'offline' : x)));
    s.on('chat', (m: ChatMessage) => setMessages((list) => [...list.slice(-199), m]));
    s.on('seats', (list: Ticket[]) => setTickets(list));
    s.on('presence', (list: { userId: string }[]) => setOnline(new Set(list.map((p) => p.userId))));
    s.on('playback', (p: Playback) => {
      target.current = { playback: p, at: Date.now() };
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
  const seats = useMemo<SeatInfo[]>(
    () =>
      allTickets
        .filter((x) => x.seat)
        .map((x) => ({ ...x.seat!, state: x.user.id === me?.id ? 'mine' : 'taken', label: `${seatName(x.seat!.row, x.seat!.col)} · ${x.user.username}` })),
    [allTickets, me?.id],
  );

  if (room.isPending) return <div className="mx-auto my-8 h-96 w-full max-w-6xl animate-pulse rounded-2xl bg-white/5" />;
  if (room.isError || status === 'removed' || status === 'closed') {
    const msg = status === 'closed' ? t('rooms.closed') : status === 'removed' ? t('rooms.removed') : t('rooms.notFound');
    return (
      <div className="glass m-auto flex flex-col items-center gap-4 p-6 text-center">
        <p>{msg}</p>
        <Link to="/rooms" className="rounded-full bg-curtain px-5 py-2 text-sm font-medium hover:bg-curtain-light">{t('nav.rooms')}</Link>
      </div>
    );
  }
  const r = room.data;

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

  return (
    <article className="mx-auto flex w-full max-w-7xl flex-col gap-6 py-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-white/60">{r.isHost ? t('rooms.youHost') : t('rooms.host', { name: r.host.username })}</p>
          <h1 className="text-2xl font-semibold sm:text-3xl">{r.name}</h1>
          <Link to={`/movies/${r.movie.id}`} className="text-white/70 underline-offset-4 hover:underline">{r.movie.title}</Link>
        </div>
        <p role="status" className="text-xs text-white/60">
          {status === 'connecting' && t('rooms.connecting')}
          {status === 'offline' && t('rooms.offline')}
          {status === 'live' && `● ${online.size} ${t('rooms.online')}`}
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="flex min-w-0 flex-col gap-3">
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
              if (r.isHost && socket) void emit(socket, 'playback', { roomId: r.id, ...p });
            }}
          />
          {blocked && (
            <div className="glass flex flex-wrap items-center justify-between gap-3 p-4">
              <p className="text-sm">{t('rooms.syncBlocked')}</p>
              <button type="button" onClick={() => void control.current?.play().then((ok) => setBlocked(!ok))} className="rounded-full bg-curtain px-5 py-2 text-sm font-medium hover:bg-curtain-light">
                ▶ {t('rooms.syncNow')}
              </button>
            </div>
          )}
          <p className="text-xs text-white/60">{seatError ? t('rooms.seatTaken') : t('rooms.pickSeat')}</p>
          <CallPanel socket={status === 'live' ? socket : null} roomId={r.id} myName={me?.username ?? ''} />
        </section>

        <aside className="flex min-w-0 flex-col gap-4">
          {mine && <TicketCard room={r} ticket={mine} />}
          {r.isHost && r.inviteCode && <InviteBox roomId={r.id} code={r.inviteCode} />}
          <ChatPanel socket={status === 'live' ? socket : null} roomId={r.id} messages={messages} meId={me?.id ?? ''} />
          <section className="glass p-4">
            <h2 className="mb-3 font-semibold">{t('rooms.guests')} ({allTickets.length})</h2>
            <ul className="flex flex-col gap-2">
              {allTickets.map((x) => (
                <li key={x.user.id} className="flex items-center gap-2 text-sm">
                  <span className="relative">
                    <Avatar url={x.user.avatarUrl} name={x.user.username} size={28} />
                    {online.has(x.user.id) && <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-screen ring-2 ring-hall" />}
                  </span>
                  <Link to={`/users/${x.user.id}`} className="min-w-0 flex-1 truncate hover:underline">{x.user.username}</Link>
                  <span className="text-xs text-white/50">{x.seat ? seatName(x.seat.row, x.seat.col) : '–'}</span>
                  {r.isHost && x.user.id !== me?.id && (
                    <button type="button" onClick={() => void removeGuest(x.user.id)} className="rounded-full px-2 py-0.5 text-xs text-pink-300 hover:bg-white/10">
                      {t('rooms.remove')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
          {r.isHost ? <ConfirmButton label={t('rooms.delete')} confirm={t('rooms.confirmDelete')} onConfirm={() => void deleteRoom()} /> : (
            <button type="button" onClick={() => void leaveRoom()} className="glass rounded-full px-4 py-2 text-sm hover:bg-white/10">{t('rooms.leave')}</button>
          )}
        </aside>
      </div>
    </article>
  );
}

function InviteBox({ roomId, code }: { roomId: string; code: string }) {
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
    <section className="glass flex flex-col gap-2 p-4">
      <label htmlFor="invite-url" className="font-semibold">{t('rooms.invite')}</label>
      <input id="invite-url" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="w-full min-w-0 rounded-xl border border-white/20 bg-black/30 px-3 py-2 text-xs" />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={copy} className="rounded-full bg-curtain px-4 py-1.5 text-sm font-medium hover:bg-curtain-light">{copied ? t('rooms.copied') : t('rooms.copy')}</button>
        <button type="button" onClick={() => void renew()} title={t('rooms.newInviteHelp')} className="rounded-full px-4 py-1.5 text-sm hover:bg-white/10">{t('rooms.newInvite')}</button>
      </div>
    </section>
  );
}

function ConfirmButton({ label, confirm, onConfirm }: { label: string; confirm: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button type="button" onClick={() => setAsking(true)} className="glass rounded-full px-4 py-2 text-sm text-pink-300 hover:bg-white/10">{label}</button>
    );
  return (
    <div className="glass flex flex-col gap-2 p-3 text-sm">
      <p>{confirm}</p>
      <div className="flex gap-2">
        <button type="button" onClick={onConfirm} className="rounded-full bg-curtain px-4 py-1.5 font-medium hover:bg-curtain-light">{label}</button>
        <button type="button" onClick={() => setAsking(false)} className="rounded-full px-4 py-1.5 hover:bg-white/10">✕</button>
      </div>
    </div>
  );
}
