import { useState } from 'react';
import { birr } from '../format';
import { fileSize, proofOf } from '../proofs';
import type { Entry } from '../types';
import Icon from './Icon';
import { ProofAction, ProofViewer } from './ProofViewer';

function Row({ entry: e, isCurrent }: { entry: Entry; isCurrent: boolean }) {
  const proof = proofOf(e);
  const [viewing, setViewing] = useState(false);
  const name = e.proof?.name ?? '';
  const view = () => setViewing(true);

  return (
    <li aria-current={isCurrent || undefined} className="p-gutter-sm flex flex-col gap-gutter-sm aria-[current]:bg-surface-container">
      <div className="flex items-start gap-gutter-md">
        {proof?.isImage && !isCurrent && (
          <button type="button" onClick={view} aria-label={`Open ${name}`} className="shrink-0 rounded-sm">
            <img src={proof.url} alt="" className="w-14 h-14 rounded-sm object-cover object-top border border-outline-variant" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <p className="font-label text-label-md">{e.name}</p>
          <p className="font-body text-body-sm text-on-surface-variant">{e.reason}</p>
          <p className="font-mono text-mono-sm text-on-surface-variant break-words">
            {e.date} · {proof ? `${name} (${fileSize(proof.size)})` : 'No proof'}
          </p>
        </div>
        <div className="shrink-0 flex flex-col items-end gap-gutter-xs">
          <span className="font-mono text-mono-md tabular-nums">+{birr(e.amount)}</span>
          {proof && (
            <ProofAction proof={proof} name={name} label={name} onView={view} className="btn-secondary">
              <Icon name={proof.isImage ? 'eye' : 'download'} className="text-body-md" />
              {proof.isImage ? 'View' : 'Download'}
            </ProofAction>
          )}
        </div>
      </div>
      {/* The pressed entry shows its image straight away. */}
      {proof?.isImage && isCurrent && (
        <button type="button" onClick={view} aria-label={`Open ${name}`} className="block w-full rounded-sm">
          <img src={proof.url} alt={`Proof for ${e.name}`} className="w-full max-h-80 object-contain rounded-sm border border-outline-variant bg-surface-container-low" />
        </button>
      )}
      {viewing && proof && <ProofViewer url={proof.url} name={name} onClose={() => setViewing(false)} />}
    </li>
  );
}

export default function EntryList({ entries, currentId }: { entries: Entry[]; currentId?: string }) {
  return (
    <ul className="divide-y divide-outline-variant">
      {entries.map((e) => (
        <Row key={e.id} entry={e} isCurrent={e.id === currentId} />
      ))}
    </ul>
  );
}
