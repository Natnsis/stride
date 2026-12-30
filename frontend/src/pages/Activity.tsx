import { useState } from 'react';
import EntryModal from '../components/EntryModal';
import Icon from '../components/Icon';
import Pager, { usePages } from '../components/Pager';
import PageTitle from '../components/PageTitle';
import ProofChip from '../components/ProofChip';
import { sum, birr } from '../format';
import { useStore } from '../store';
import { useMediaQuery } from '../useMediaQuery';
import type { Entry, Visibility } from '../types';

const cell = 'px-gutter-sm py-gutter-sm';
const columns = ['#', 'Date', 'Name', 'Reason', 'Proof', 'Visibility', 'Amount', 'Action'];

export default function Activity() {
  const { entries, setVisibility, deleteEntry } = useStore();
  const [filter, setFilter] = useState<'all' | Visibility>('all');
  const isWide = useMediaQuery('(min-width: 1024px)');
  const [editing, setEditing] = useState<Entry | null>(null);

  const approved = entries.filter((e) => e.visibility === 'approved').length;
  const { shown, ...pager } = usePages(entries.filter((e) => filter === 'all' || e.visibility === filter));

  function remove(entry: Entry) {
    if (window.confirm(`Delete "${entry.name}" (${birr(entry.amount)})? This cannot be undone.`)) void deleteEntry(entry.id);
  }

  function visibilityButton(e: Entry) {
    const isApproved = e.visibility === 'approved';
    return (
      <button
        type="button"
        onClick={() => setVisibility(e.id, isApproved ? 'private' : 'approved')}
        title={isApproved ? 'Make private' : 'Approve for tower'}
        className={`tap inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-sm border font-label text-label-sm ${
          isApproved ? 'bg-success-container text-on-success-container border-transparent' : 'bg-surface-container text-on-surface-variant border-outline-variant'
        }`}
      >
        <Icon name={isApproved ? 'eye' : 'eye-slash'} className="text-body-md" />
        {isApproved ? 'Approved' : 'Private'}
      </button>
    );
  }

  function actions(e: Entry) {
    return (
      <span className="inline-flex gap-gutter-xs">
        <button type="button" aria-label={`Edit ${e.name}`} title="Edit entry" onClick={() => setEditing(e)} className="btn-icon w-7 h-7">
          <Icon name="pencil" className="text-body-md" />
        </button>
        <button type="button" aria-label={`Delete ${e.name}`} title="Delete entry" onClick={() => remove(e)} className="btn-icon w-7 h-7 hover:text-error">
          <Icon name="trash" className="text-body-md" />
        </button>
      </span>
    );
  }

  return (
    <>
      <PageTitle title="Activity Audit" badge={`Total saved: ${birr(sum(entries.map((e) => e.amount)))}`}>
        Approved entries appear when competitors press your tower on the Board.
      </PageTitle>

      <section className="panel p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <select
          aria-label="Filter by tower visibility"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value as typeof filter);
            pager.setPage(0);
          }}
          className="rounded-sm border border-outline-variant bg-surface-container-lowest pl-gutter-md pr-section py-gutter-xs font-label text-label-md"
        >
          <option value="all">All entries ({entries.length})</option>
          <option value="approved">Approved for tower</option>
          <option value="private">Private only</option>
        </select>
        <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
          {approved} approved · {entries.length - approved} private
        </span>
      </section>

      {isWide ? (
        <section className="panel w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-container-low border-b border-outline-variant">
              <tr>
                {columns.map((c) => (
                  <th key={c} scope="col" className={`${cell} font-label text-label-md text-on-surface-variant ${c === 'Amount' || c === 'Action' ? 'text-right' : ''}`}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {shown.map((e, i) => {
                return (
                  <tr key={e.id} className="hover:bg-surface-container-low transition-colors duration-state-change">
                    <td className={`${cell} font-mono text-mono-sm text-on-surface-variant tabular-nums`}>{pager.start + i + 1}</td>
                    <td className={`${cell} font-mono text-mono-sm text-on-surface-variant tabular-nums whitespace-nowrap`}>{e.date}</td>
                    <td className={`${cell} font-label text-label-md`}>{e.name}</td>
                    <td className={`${cell} font-body text-body-sm text-on-surface-variant`}>{e.reason}</td>
                    <td className={cell}>
                      <ProofChip entry={e} />
                    </td>
                    <td className={cell}>
                      {visibilityButton(e)}
                    </td>
                    <td className={`${cell} text-right font-mono text-mono-md text-success tabular-nums`}>+{birr(e.amount)}</td>
                    <td className={`${cell} text-right whitespace-nowrap`}>
                      {actions(e)}
                    </td>
                  </tr>
                );
              })}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={columns.length} className="p-gutter-lg text-center font-body text-body-md text-on-surface-variant">No entries to show.</td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      ) : (
        <ul className="panel divide-y divide-outline-variant">
          {shown.map((e) => (
            <li key={e.id} className="p-gutter-md flex flex-col gap-gutter-sm">
              <div className="flex items-start justify-between gap-gutter-md">
                <div className="min-w-0">
                  <h2 className="font-label text-label-lg text-on-surface">{e.name}</h2>
                  <p className="font-body text-body-sm text-on-surface-variant">{e.reason}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-mono-md tabular-nums">+{birr(e.amount)}</p>
                  <p className="font-mono text-mono-sm text-on-surface-variant tabular-nums">{e.date}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                {visibilityButton(e)}
                <ProofChip entry={e} />
                <span className="ml-auto">{actions(e)}</span>
              </div>
            </li>
          ))}
          {shown.length === 0 && <li className="p-gutter-lg text-center font-body text-body-md text-on-surface-variant">No entries to show.</li>}
        </ul>
      )}

      <Pager {...pager} label="Activity pages" className="panel p-gutter-md" />

      {editing && <EntryModal entry={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
