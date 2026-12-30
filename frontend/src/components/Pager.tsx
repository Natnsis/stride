import { useState } from 'react';
import Icon from './Icon';

const PAGE_SIZE = 10;

export function usePages<T>(items: T[]) {
  const [wanted, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  // Deleting or filtering can leave the wanted page past the end.
  const page = Math.min(wanted, pages - 1);
  const start = page * PAGE_SIZE;
  return { page, pages, start, total: items.length, shown: items.slice(start, start + PAGE_SIZE), setPage };
}

type Props = Omit<ReturnType<typeof usePages>, 'shown'> & { label: string; className?: string };

const arrow = 'btn-icon w-10 h-10 disabled:opacity-40 disabled:pointer-events-none';

/** Previous and next arrows. Hidden when everything fits on one page. */
export default function Pager({ page, pages, start, total, setPage, label, className = '' }: Props) {
  if (pages === 1) return null;
  return (
    <nav aria-label={label} className={`flex items-center justify-between gap-gutter-sm ${className}`}>
      <p className="whitespace-nowrap font-mono text-mono-sm text-on-surface-variant tabular-nums" aria-live="polite">
        {start + 1} to {Math.min(start + PAGE_SIZE, total)} of {total}
      </p>
      <div className="flex items-center gap-gutter-sm">
        <button type="button" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)} className={arrow}>
          <Icon name="arrow-left" className="text-title-lg" />
        </button>
        <span className="whitespace-nowrap font-mono text-mono-sm tabular-nums">Page {page + 1} of {pages}</span>
        <button type="button" aria-label="Next page" disabled={page === pages - 1} onClick={() => setPage(page + 1)} className={arrow}>
          <Icon name="arrow-right" className="text-title-lg" />
        </button>
      </div>
    </nav>
  );
}
