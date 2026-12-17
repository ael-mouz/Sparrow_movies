import type { ReactNode } from 'react';
import { HALL, seatName, type SeatInfo } from './seats';

const FILL = { free: 'fill-curtain hover:fill-curtain-light', taken: 'fill-white/15', mine: 'fill-screen' } as const;

/** Flat cinema: the film on a glowing screen between curtains, rows of seats below. */
export function Hall2D({
  children,
  seats,
  onSelectSeat,
  decorated = true,
}: {
  children: ReactNode;
  seats: SeatInfo[];
  onSelectSeat?: (s: SeatInfo) => void;
  /** false: just the screen, no hall around it (the element tree stays the same so the video keeps playing) */
  decorated?: boolean;
}) {
  const byKey = new Map(seats.map((s) => [`${s.row}-${s.col}`, s]));
  return (
    <div className={decorated ? 'relative overflow-hidden rounded-2xl bg-[radial-gradient(ellipse_at_top,#2a0d18_0%,#07060a_70%)] px-[6%] pt-6 pb-2' : 'relative'}>
      {decorated && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-[7%] bg-gradient-to-r from-[#5c0b22] to-transparent" />}
      {decorated && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-[7%] bg-gradient-to-l from-[#5c0b22] to-transparent" />}
      <div className={decorated ? 'relative overflow-hidden rounded-md shadow-[0_0_80px_-10px_rgba(47,184,176,0.45)] ring-1 ring-white/10' : 'relative'}>{children}</div>
      {decorated && <svg viewBox={`0 0 ${HALL.cols * 10 + 8} ${HALL.rows * 9 + 4}`} className="mx-auto mt-4 w-full max-w-3xl" role={onSelectSeat ? 'group' : 'img'} aria-label="Seats">
        {Array.from({ length: HALL.rows }, (_, row) =>
          Array.from({ length: HALL.cols }, (_, col) => {
            const seat = byKey.get(`${row}-${col}`) ?? { row, col, state: 'free' as const };
            const x = col * 10 + (col >= HALL.cols / 2 ? 8 : 0) + 1;
            const curve = Math.pow((col - (HALL.cols - 1) / 2) / HALL.cols, 2) * 10;
            const y = row * 9 + 2 - curve;
            const clickable = onSelectSeat && seat.state === 'free';
            return (
              <rect
                key={`${row}-${col}`}
                x={x}
                y={y + 4}
                width={8}
                height={6}
                rx={2}
                className={`${FILL[seat.state]} transition-colors ${clickable ? 'cursor-pointer' : ''}`}
                onClick={clickable ? () => onSelectSeat(seat) : undefined}
              >
                <title>{seat.label ?? seatName(row, col)}</title>
              </rect>
            );
          }),
        )}
      </svg>}
    </div>
  );
}
