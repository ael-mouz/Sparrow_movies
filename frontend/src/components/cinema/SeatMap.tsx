import { useTranslation } from 'react-i18next';
import { HALL, seatName, type SeatInfo } from './seats';

const FILL = {
  free: 'fill-paper/12 hover:fill-lamp/70',
  taken: 'fill-velvet',
  mine: 'fill-lamp',
} as const;

/** The hall seen from above, the screen at the top: pick where you sit. */
export function SeatMap({ seats, onSelect }: { seats: SeatInfo[]; onSelect?: (s: SeatInfo) => void }) {
  const { t } = useTranslation();
  const byKey = new Map(seats.map((s) => [`${s.row}-${s.col}`, s]));
  const w = HALL.cols * 10 + 10;
  return (
    <div className="flex flex-col gap-4">
      <svg viewBox={`0 0 ${w} ${HALL.rows * 10 + 22}`} className="w-full" role="group" aria-label={t('rooms.seats')}>
        <path d={`M8 6 Q${w / 2} 0 ${w - 8} 6`} className="fill-none stroke-paper/50" strokeWidth={1.5} strokeLinecap="round" />
        <text x={w / 2} y={14} textAnchor="middle" className="fill-haze text-[5px] font-semibold">{t('rooms.screen')}</text>
        {Array.from({ length: HALL.rows }, (_, row) =>
          Array.from({ length: HALL.cols }, (_, col) => {
            const seat = byKey.get(`${row}-${col}`) ?? { row, col, state: 'free' as const };
            const x = col * 10 + (col >= HALL.cols / 2 ? 9 : 1);
            const y = row * 10 + 20;
            const clickable = !!onSelect && seat.state === 'free';
            const label = seat.label ?? seatName(row, col);
            return (
              <rect
                key={`${row}-${col}`}
                x={x}
                y={y}
                width={8}
                height={7}
                rx={2}
                className={`${FILL[seat.state]} transition-colors ${clickable ? 'cursor-pointer' : ''}`}
                onClick={clickable ? () => onSelect(seat) : undefined}
                role={clickable ? 'button' : undefined}
                tabIndex={clickable ? 0 : undefined}
                aria-label={clickable ? t('rooms.sitAt', { seat: label }) : label}
                onKeyDown={clickable ? (e) => (e.key === 'Enter' || e.key === ' ') && onSelect(seat) : undefined}
              >
                <title>{label}</title>
              </rect>
            );
          }),
        )}
      </svg>
      <ul className="flex gap-5 text-xs text-haze">
        <li className="flex items-center gap-1.5"><span className="size-3 rounded bg-lamp" />{t('rooms.legendYou')}</li>
        <li className="flex items-center gap-1.5"><span className="size-3 rounded bg-velvet" />{t('rooms.legendTaken')}</li>
        <li className="flex items-center gap-1.5"><span className="size-3 rounded bg-paper/12" />{t('rooms.legendFree')}</li>
      </ul>
    </div>
  );
}
