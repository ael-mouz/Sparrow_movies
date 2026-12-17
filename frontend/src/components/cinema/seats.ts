export type SeatState = 'free' | 'taken' | 'mine';

export interface SeatInfo {
  row: number;
  col: number;
  state: SeatState;
  label?: string;
}

export const HALL = { rows: 8, cols: 12 } as const;

export const seatName = (row: number, col: number) => `${String.fromCharCode(65 + row)}${col + 1}`;
