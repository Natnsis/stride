import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { currentDay } from '../period';
import { fileSize, MAX_PROOF_BYTES, prepareProof, PROOF_ACCEPT, proofOf } from '../proofs';
import { useStore } from '../store';
import type { Entry, Visibility } from '../types';
import Modal from './Modal';

const label = 'font-label text-label-md text-on-surface';

export default function EntryModal({ entry, onClose }: { entry?: Entry; onClose: () => void }) {
  const { saveEntry } = useStore();
  const [name, setName] = useState(entry?.name ?? '');
  const [reason, setReason] = useState(entry?.reason ?? '');
  const [amount, setAmount] = useState(entry ? String(entry.amount) : '');
  const [date, setDate] = useState(entry?.date ?? currentDay);
  const [visibility, setVisibility] = useState<Visibility>(entry?.visibility ?? 'private');
  const [proof, setProof] = useState(entry?.proof?.name ?? null);
  /** A newly chosen file. Undefined keeps the saved one, null removes it. */
  const [picked, setPicked] = useState<Blob | null>();
  const [pickedUrl, setPickedUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  /** Set once the entry exists, so trying again after a failed upload does not add it twice. */
  const savedId = useRef(entry?.id);
  const [busy, setBusy] = useState(false);
  const saved = entry && proofOf(entry);
  const preview = picked === undefined ? saved?.isImage && saved.url : pickedUrl;
  const size = picked === undefined ? saved?.size : picked?.size;

  useEffect(() => {
    if (!picked?.type.startsWith('image/')) return setPickedUrl(null);
    const url = URL.createObjectURL(picked);
    setPickedUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [picked]);

  async function chooseProof(e: ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      setPicked(await prepareProof(file));
      setProof(file.name);
    } catch (problem) {
      input.value = '';
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function removeProof() {
    setPicked(null);
    setProof(null);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !name.trim() || !reason.trim()) return;
    setBusy(true);
    setError('');
    const isNew = !savedId.current;
    try {
      await saveEntry({ name: name.trim(), reason: reason.trim(), amount: Number(amount), date, visibility }, savedId.current, picked && { file: picked, name: proof! }, (id) => {
        savedId.current = id;
      });
      onClose();
    } catch (problem) {
      setError(`${isNew && savedId.current ? 'The entry is saved, but its proof is not. ' : ''}${(problem as Error).message}`);
      setBusy(false);
    }
  }

  return (
    <Modal title={entry ? 'Edit entry' : 'Add income'} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-gutter-md">
        <label className="flex flex-col gap-gutter-xs">
          <span className={label}>Name</span>
          <input className="field" required pattern=".*\S.*" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="flex flex-col gap-gutter-xs">
          <span className={label}>Reason</span>
          <input className="field" required pattern=".*\S.*" value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <div className="grid grid-cols-2 gap-gutter-md">
          <label className="flex flex-col gap-gutter-xs">
            <span className={label}>Amount (birr)</span>
            <input className="field font-mono tabular-nums" type="number" inputMode="decimal" min="1" step="1" required value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label className="flex flex-col gap-gutter-xs">
            <span className={label}>Date</span>
            <input className="field font-mono" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>
        <label className="flex flex-col gap-gutter-xs">
          <span className={label}>Visibility</span>
          <select className="field" value={visibility} onChange={(e) => setVisibility(e.target.value as Visibility)}>
            <option value="private">Private</option>
            <option value="approved">Approved for tower</option>
          </select>
        </label>
        <div className="flex flex-col gap-gutter-xs">
          <label className="flex flex-col gap-gutter-xs">
            <span className={label}>Proof (optional)</span>
            <input type="file" accept={PROOF_ACCEPT} className="font-body text-body-sm" onChange={chooseProof} />
          </label>
          {preview && <img src={preview} alt="Proof preview" className="max-h-40 w-full object-contain rounded-sm border border-outline-variant bg-surface-container-low" />}
          {proof && (
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="min-w-0 truncate font-body text-body-sm text-on-surface-variant">{proof}{size !== undefined && ` (${fileSize(size)})`}</span>
              <button type="button" onClick={removeProof} className="btn-secondary">Remove</button>
            </div>
          )}
          <p className="font-body text-body-sm text-on-surface-variant">Image or document, up to {fileSize(MAX_PROOF_BYTES)}. Your group can view or download it once the entry is approved.</p>
        </div>
        {error && <p role="alert" className="font-body text-body-sm font-semibold">{error}</p>}
        <div className="flex items-center justify-end gap-gutter-sm pt-gutter-md border-t border-outline-variant">
          <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={busy} className="btn-primary disabled:opacity-40">{busy ? 'Saving' : entry ? 'Save changes' : 'Add income'}</button>
        </div>
      </form>
    </Modal>
  );
}
