import { useEffect, useId, useRef, type ReactNode } from 'react';
import Icon from './Icon';
import Problem from './Problem';

/** Mount to open. The native dialog handles focus trapping and Escape. */
export default function Modal({ title, wide = false, onClose, children }: { title: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={`m-auto w-[calc(100%-32px)] ${wide ? 'max-w-2xl' : 'max-w-md'} bg-surface-container-lowest text-on-surface overscroll-contain border border-outline-variant rounded-md p-gutter-md sm:p-gutter-lg backdrop:bg-inverse-surface/60`}
    >
      <div className="flex flex-col gap-gutter-md">
        <header className="flex items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
          <h2 id={titleId} className="font-headline text-headline-md">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="btn-icon w-9 h-9">
            <Icon name="x" className="text-title-lg" />
          </button>
        </header>
        <Problem />
        {children}
      </div>
    </dialog>
  );
}
