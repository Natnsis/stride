import type { Entry } from './types';

export const usd = (n: number) => '$' + n.toLocaleString('en-US');
export const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
export const approvedOnly = (entries: Entry[]) => entries.filter((e) => e.visibility === 'approved');
/** Only approved entries count towards a tower, so private amounts are never revealed to the group. */
export const towerTotal = (entries: Entry[]) => sum(approvedOnly(entries).map((e) => e.amount));
