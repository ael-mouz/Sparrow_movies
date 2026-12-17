import { RotateCw } from 'lucide-react';
import { useRef, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { seatName } from '../../components/cinema/seats';
import type { Room, Ticket } from '../../lib/types';

/** Bars of a barcode drawn from the ticket's own code, so every ticket's is different. */
function Barcode({ code, className = '' }: { code: string; className?: string }) {
  let h = 2166136261;
  const bars: number[] = [];
  for (let i = 0; i < 46; i++) {
    h = Math.imul(h ^ code.charCodeAt(i % code.length), 16777619) >>> 0;
    bars.push(1 + (h % 3));
  }
  let x = 0;
  return (
    <svg viewBox="0 0 140 40" preserveAspectRatio="none" aria-hidden="true" className={className}>
      {bars.map((w, i) => {
        const r = i % 2 === 0 ? <rect key={i} x={x} y={0} width={w} height={40} className="fill-night" /> : null;
        x += w + (i % 2 ? 1 : 0);
        return r;
      })}
    </svg>
  );
}

/**
 * The room's ticket as a printed cinema ticket you can turn in your hand: it leans toward the
 * pointer, catches the light, and flips over to show its stub. Still under reduced motion.
 */
export function TicketCard({ room, ticket }: { room: Room; ticket: Ticket }) {
  const { t, i18n } = useTranslation();
  const card = useRef<HTMLDivElement>(null);
  const [flipped, setFlipped] = useState(false);
  const still = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const seat = ticket.seat ? seatName(ticket.seat.row, ticket.seat.col) : '–';
  const when = room.startsAt ? new Date(room.startsAt) : null;
  const date = when ? when.toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' }) : t('rooms.ticketAnytime');
  const time = when ? when.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' }) : '—';
  const code = ticket.code.toUpperCase();

  const lean = (e: PointerEvent) => {
    const el = card.current;
    if (!el || still || e.pointerType === 'touch') return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--rx', `${(-y * 12).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${(x * 16).toFixed(2)}deg`);
    el.style.setProperty('--gx', `${((x + 0.5) * 100).toFixed(1)}%`);
    el.style.setProperty('--gy', `${((y + 0.5) * 100).toFixed(1)}%`);
  };
  const rest = () => {
    const el = card.current;
    if (!el) return;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  };

  const face = 'absolute inset-0 overflow-hidden rounded-2xl [backface-visibility:hidden]';
  return (
    <section aria-label={t('rooms.ticket')} className="[perspective:1100px]">
      <div
        ref={card}
        onPointerMove={lean}
        onPointerLeave={rest}
        style={{ transform: `rotateX(var(--rx, 0deg)) rotateY(calc(var(--ry, 0deg) + ${flipped ? 180 : 0}deg))` }}
        className="relative aspect-[2.35/1] w-full transition-transform duration-500 ease-[var(--ease-out-soft)] [transform-style:preserve-3d]"
      >
        {/* front: the film, the hall, the seat */}
        <div className={`${face} flex bg-[linear-gradient(135deg,#f4e7cf,#e8d4b0)] text-night shadow-2xl shadow-black/60`}>
          {room.movie.coverUrl && <img src={room.movie.coverUrl} alt="" className="h-full w-[24%] shrink-0 object-cover" />}
          <div className="flex min-w-0 flex-1 flex-col justify-between p-3 sm:p-4">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] opacity-60">Gloam · {t('rooms.ticketHall')}</p>
              <p className="rounded-full bg-velvet px-2 py-0.5 text-[10px] font-semibold text-paper">{t('rooms.admit')}</p>
            </div>
            <p className="line-clamp-2 font-display text-lg leading-tight sm:text-xl">{room.movie.title}</p>
            <dl className="grid grid-cols-3 gap-2 font-mono text-[11px] leading-tight">
              <div><dt className="opacity-55">{t('stubs.date')}</dt><dd className="truncate">{date}</dd></div>
              <div><dt className="opacity-55">{t('rooms.ticketTime')}</dt><dd>{time}</dd></div>
              <div><dt className="opacity-55">{t('rooms.ticketRoom')}</dt><dd className="truncate">{room.name}</dd></div>
            </dl>
          </div>
          {/* the stub, past the perforation */}
          <div className="relative flex w-[26%] shrink-0 flex-col items-center justify-center gap-1 border-l-2 border-dashed border-night/25 bg-lamp/85 p-2 text-center">
            <p className="text-[10px] font-semibold opacity-70">{t('rooms.seat')}</p>
            <p className="font-display text-4xl leading-none">{seat}</p>
            <p className="font-mono text-[10px] opacity-70">{code.slice(0, 8)}</p>
            <span aria-hidden="true" className="absolute -left-2 -top-2 size-4 rounded-full bg-night" />
            <span aria-hidden="true" className="absolute -bottom-2 -left-2 size-4 rounded-full bg-night" />
          </div>
          {/* foil strip and a moving glint */}
          {room.movie.coverUrl && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-[24%] w-1.5 bg-[linear-gradient(180deg,#d9a95b,#f7e3b3,#a3383a,#d9a95b)] opacity-80" />}
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_var(--gx,30%)_var(--gy,20%),rgb(255_255_255/0.45),transparent_45%)] mix-blend-soft-light" />
        </div>

        {/* back: the barcode and the small print */}
        <div className={`${face} flex flex-col justify-between bg-[linear-gradient(135deg,#e8d4b0,#d8c094)] p-4 text-night [transform:rotateY(180deg)]`}>
          <div className="flex items-center justify-between">
            <p className="font-display text-lg">Gloam</p>
            <p className="font-mono text-xs opacity-70">{t('rooms.ticketNo')} {code}</p>
          </div>
          <Barcode code={code} className="h-12 w-full" />
          <p className="text-[11px] leading-snug opacity-70">{t('rooms.ticketSmallPrint', { host: room.host.username })}</p>
        </div>
      </div>
      <button type="button" onClick={() => setFlipped(!flipped)} className="btn btn-sm btn-quiet mt-3">
        <RotateCw aria-hidden="true" className="size-4" /> {flipped ? t('rooms.ticketFront') : t('rooms.ticketBack')}
      </button>
    </section>
  );
}
