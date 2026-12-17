import { useTranslation } from 'react-i18next';
import { seatName } from '../../components/cinema/seats';
import type { Room, Ticket } from '../../lib/types';

/** A cinema ticket stub: room, film, seat and the ticket number. */
export function TicketCard({ room, ticket }: { room: Room; ticket: Ticket }) {
  const { t, i18n } = useTranslation();
  return (
    <section aria-label={t('rooms.ticket')} className="relative flex overflow-hidden rounded-2xl bg-gradient-to-br from-gold/90 to-amber-600 text-hall shadow-lg">
      <div className="flex min-w-0 flex-1 flex-col gap-1 p-4">
        <p className="text-[10px] font-semibold tracking-[0.3em] uppercase opacity-70">{t('rooms.admit')}</p>
        <p className="truncate text-lg font-semibold">{room.movie.title}</p>
        <p className="truncate text-sm opacity-80">{room.name}</p>
        {room.startsAt && (
          <p className="text-xs opacity-80">
            {t('rooms.startsAt', { date: new Date(room.startsAt).toLocaleString(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' }) })}
          </p>
        )}
        <p className="mt-1 font-mono text-[11px] opacity-70">#{ticket.code.toUpperCase()}</p>
      </div>
      <div className="flex w-24 shrink-0 flex-col items-center justify-center border-l-2 border-dashed border-hall/40 p-3 text-center">
        <p className="text-[10px] font-semibold tracking-widest uppercase opacity-70">{t('rooms.seat')}</p>
        <p className="text-2xl font-bold">{ticket.seat ? seatName(ticket.seat.row, ticket.seat.col) : '?'}</p>
        {!ticket.seat && <p className="text-[10px] leading-tight opacity-80">{t('rooms.noSeat')}</p>}
      </div>
      <span aria-hidden="true" className="absolute top-1/2 right-[5.6rem] size-4 -translate-y-1/2 translate-x-1/2 rounded-full bg-hall" />
    </section>
  );
}
