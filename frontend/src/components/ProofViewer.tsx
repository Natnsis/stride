import { useEffect, useRef, type ReactNode } from 'react';
import type { Proof } from '../proofs';
import Icon from './Icon';

/** Full-screen view of a proof image. */
export function ProofViewer({ url, name, onClose }: { url: string; name: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={name}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation(); // Keep the details behind it open.
        onClose();
      }}
      className="on-dark m-0 w-screen h-dvh max-w-none max-h-none bg-inverse-surface text-white"
    >
      <div className="h-full flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        <header className="flex items-center justify-between gap-gutter-md p-gutter-md">
          <p className="min-w-0 truncate font-label text-label-lg">{name}</p>
          <button type="button" aria-label="Close image" onClick={onClose} className="inline-flex items-center justify-center w-11 h-11 shrink-0 rounded hover:bg-white/15 focus-visible:outline-white">
            <Icon name="x" className="text-title-lg" />
          </button>
        </header>
        <div className="flex-1 min-h-0 p-gutter-md pt-0">
          <img src={url} alt={name} className="w-full h-full object-contain" />
        </div>
      </div>
    </dialog>
  );
}

/** Opens an image, or downloads any other kind of file. */
export function ProofAction({ proof, name, onView, className, label, children }: { proof: Proof; name: string; onView: () => void; className: string; label: string; children: ReactNode }) {
  if (proof.isImage) return <button type="button" onClick={onView} aria-label={`View ${label}`} className={className}>{children}</button>;
  return <a href={proof.url} download={name} aria-label={`Download ${label}`} className={className}>{children}</a>;
}
