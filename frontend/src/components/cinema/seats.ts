export type SeatState = 'free' | 'taken' | 'mine';

export interface SeatInfo {
  row: number;
  col: number;
  state: SeatState;
  label?: string;
}

export const HALL = { rows: 8, cols: 12 } as const;

/** a hall for one: every seat free but the viewer's */
export const soloSeats = (viewer: { row: number; col: number }): SeatInfo[] =>
  Array.from({ length: HALL.rows * HALL.cols }, (_, i) => {
    const row = Math.floor(i / HALL.cols);
    const col = i % HALL.cols;
    return { row, col, state: row === viewer.row && col === viewer.col ? 'mine' : 'free' };
  });

export const seatName = (row: number, col: number) => `${String.fromCharCode(65 + row)}${col + 1}`;
