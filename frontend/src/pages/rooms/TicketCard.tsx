import { useTranslation } from 'react-i18next';
import { seatName } from '../../components/cinema/seats';
import type { Room, Ticket } from '../../lib/types';

/** A paper ticket stub: the film, the seat, the ticket number. */
export function TicketCard({ room, ticket }: { room: Room; ticket: Ticket }) {
  const { t } = useTranslation();
  return (
    <section aria-label={t('rooms.ticket')} className="relative flex overflow-hidden rounded-2xl bg-lamp text-night">
      <div className="flex min-w-0 flex-1 flex-col justify-center p-4">
        <p className="truncate font-display text-lg font-bold leading-tight">{room.movie.title}</p>
        <p className="mt-0.5 font-mono text-xs opacity-70">{ticket.code.toUpperCase()}</p>
      </div>
      <div className="flex w-24 shrink-0 flex-col items-center justify-center border-l-2 border-dashed border-night/30 p-3 text-center">
        <p className="text-xs font-semibold opacity-70">{t('rooms.seat')}</p>
        <p className="font-display text-3xl font-extrabold leading-none">{ticket.seat ? seatName(ticket.seat.row, ticket.seat.col) : '–'}</p>
      </div>
      {/* the punched notches of a real stub */}
      <span aria-hidden="true" className="absolute -top-2 right-[5.5rem] size-4 rounded-full bg-night" />
      <span aria-hidden="true" className="absolute -bottom-2 right-[5.5rem] size-4 rounded-full bg-night" />
    </section>
  );
}
