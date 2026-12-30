import type { Entry } from './types';

export const periods = [
  { id: 'week', label: 'Week', days: 7 },
  { id: 'month', label: 'Month', days: 30 },
  { id: 'quarter', label: 'Quarter', days: 90 },
] as const;

export type Period = (typeof periods)[number];

const shift = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

export function currentDay() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** A rolling window of `days`, ending today. `back: 1` gives the window just before it. */
export function windowOf({ days }: Period, back = 0) {
  const to = shift(currentDay(), -days * back);
  return { from: shift(to, 1 - days), to };
}

export const within = (entries: Entry[], { from, to }: { from: string; to: string }) => entries.filter((e) => e.date >= from && e.date <= to);

const short = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const rangeLabel = ({ from, to }: { from: string; to: string }) => `${short.format(new Date(from))} to ${short.format(new Date(to))}`;
