import type { Entry } from './types';

/** The space does not break, so an amount stays on one line. */
export const birr = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }) + '\u00a0Br';
const short = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
/** For tight spots: 12.5K Br, 1.3M Br. */
export const shortBirr = (n: number) => short.format(n) + '\u00a0Br';
export const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
export const approvedOnly = (entries: Entry[]) => entries.filter((e) => e.visibility === 'approved');
/** Only approved entries count towards a tower, so private amounts are never revealed to the group. */
export const towerTotal = (entries: Entry[]) => sum(approvedOnly(entries).map((e) => e.amount));
