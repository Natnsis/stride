import { useState } from 'react';
import { proofOf } from '../proofs';
import type { Entry } from '../types';
import Icon from './Icon';
import { ProofAction, ProofViewer } from './ProofViewer';

const chip = 'tap chip gap-gutter-xs px-gutter-xs bg-surface-container-low';

/** File name in the Activity table. Press to view an image or download a file. */
export default function ProofChip({ entry }: { entry: Entry }) {
  const proof = proofOf(entry);
  const [viewing, setViewing] = useState(false);
  const name = entry.proof?.name ?? 'No proof';
  const content = (
    <>
      <Icon name={!proof ? 'file-x' : proof.isImage ? 'image' : 'download'} className={`text-body-md ${proof ? 'text-primary' : ''}`} />
      <span className="max-w-20 sm:max-w-32 truncate" title={name}>{name}</span>
    </>
  );
  if (!proof) return <span className={chip}>{content}</span>;
  return (
    <>
      <ProofAction proof={proof} name={name} label={name} onView={() => setViewing(true)} className={`${chip} hover:border-primary transition-colors duration-state-change`}>{content}</ProofAction>
      {viewing && <ProofViewer url={proof.url} name={name} onClose={() => setViewing(false)} />}
    </>
  );
}
