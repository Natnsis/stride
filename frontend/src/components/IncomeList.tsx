import type { ColorId } from '../colors';
import { birr } from '../format';
import type { Entry } from '../types';
import Avatar from './Avatar';
import Pager, { usePages } from './Pager';

export interface IncomeRow {
  entry: Entry;
  /** Shown beside the entry when several people share the list. */
  person?: { name: string; avatar: string | null; color: ColorId };
}

/** Give this a `key` that changes with the filters so it starts again from page 1. */
export default function IncomeList({ rows }: { rows: IncomeRow[] }) {
  const { shown, ...pager } = usePages(rows);

  return (
    <>
      <ul className="divide-y divide-outline-variant">
        {shown.map(({ entry, person }) => (
          <li key={entry.id} className="py-gutter-sm flex items-center gap-gutter-md">
            {person && <Avatar person={person} labelled />}
            <div className="min-w-0 flex-1">
              <p className="font-label text-label-md">{entry.name}</p>
              <p className="font-body text-body-sm text-on-surface-variant">{entry.reason}</p>
            </div>
            <div className="text-right shrink-0">
              <p className="font-mono text-mono-md tabular-nums">+{birr(entry.amount)}</p>
              <p className="font-mono text-mono-sm text-on-surface-variant tabular-nums">{entry.date}</p>
            </div>
          </li>
        ))}
      </ul>
      <Pager {...pager} label="Income pages" className="pt-gutter-md border-t border-outline-variant" />
    </>
  );
}
