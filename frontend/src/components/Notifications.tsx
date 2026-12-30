import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../store';
import type { Request } from '../types';
import Avatar from './Avatar';
import Icon from './Icon';

export default function Notifications() {
  const { bell: news, group, isFull, answer, markRead } = useStore();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const bell = useRef<HTMLButtonElement>(null);
  const { waiting } = news;
  /** The request being answered, so it cannot be pressed twice. */
  const [busyId, setBusyId] = useState('');

  // Marked on close, so new messages stay highlighted while they are being read.
  function close() {
    void markRead();
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      close();
      bell.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function reply(kind: 'join' | 'friend', id: string, choice: 'accept' | 'reject') {
    setBusyId(id);
    await answer(kind, id, choice);
    setBusyId('');
  }

  function request(kind: 'join' | 'friend', { id, person, createdAt }: Request) {
    const blocked = kind === 'join' && isFull;
    return (
      <li key={id} className="p-gutter-md flex gap-gutter-sm">
        <Avatar person={person} />
        <div className="min-w-0 flex-1 flex flex-col gap-gutter-xs">
          <p className="font-body text-body-sm">
            <span className="font-semibold">{person.name}</span> {kind === 'join' ? `asked to join ${group?.name}.` : 'sent you a friend request.'}
          </p>
          <p className="font-mono text-mono-sm text-on-surface-variant">{createdAt.slice(0, 10)}</p>
          <div className="flex gap-gutter-sm pt-gutter-xs">
            <button type="button" disabled={blocked || busyId === id} aria-label={`Accept ${person.name}`} onClick={() => reply(kind, id, 'accept')} className="btn-primary py-gutter-sm disabled:opacity-40 disabled:pointer-events-none">Accept</button>
            <button type="button" disabled={busyId === id} aria-label={`Reject ${person.name}`} onClick={() => reply(kind, id, 'reject')} className="btn-secondary py-gutter-sm disabled:opacity-40 disabled:pointer-events-none">Reject</button>
          </div>
          {blocked && (
            <p className="font-body text-body-sm text-on-surface-variant">
              Your group is full. <Link to="/group" onClick={close} className="text-on-surface underline">Remove someone</Link> to make room.
            </p>
          )}
        </div>
      </li>
    );
  }

  return (
    <div ref={root} className="sm:relative">
      <button ref={bell} type="button" onClick={() => (open ? close() : setOpen(true))} aria-expanded={open} aria-label={waiting ? `Notifications, ${waiting} waiting` : 'Notifications'} className="relative inline-flex items-center justify-center shrink-0 w-11 h-11 sm:w-9 sm:h-9 rounded text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface transition-colors duration-state-change">
        <Icon name="bell" className="text-title-lg" />
        {waiting > 0 && (
          <span aria-hidden="true" className="absolute top-0.5 right-0.5 sm:-top-0.5 sm:-right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-on-primary font-label text-[11px] leading-[18px] font-semibold text-center tabular-nums">{waiting}</span>
        )}
      </button>
      {open && (
        <section aria-label="Notifications" className="absolute right-0 top-full mt-gutter-sm w-full sm:w-96 max-h-[70dvh] overflow-y-auto overscroll-contain bg-surface-container-lowest border border-outline-variant rounded-md">
          <h2 className="p-gutter-md font-headline text-title-lg border-b border-outline-variant">Notifications</h2>
          {news.joinRequests.length + news.friendRequests.length + news.notices.length > 0 ? (
            <ul className="divide-y divide-outline-variant">
              {news.joinRequests.map((r) => request('join', r))}
              {news.friendRequests.map((r) => request('friend', r))}
              {news.notices.map((n) => (
                <li key={n.id} className={`p-gutter-md flex gap-gutter-sm ${n.read ? '' : 'bg-surface-container-low'}`}>
                  <Icon name="bell" className="mt-0.5 text-title-md" />
                  <div className="min-w-0 flex-1 flex flex-col gap-gutter-xs">
                    <p className="font-body text-body-sm">{n.text}</p>
                    <p className="font-mono text-mono-sm text-on-surface-variant">{n.createdAt.slice(0, 10)}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-gutter-md font-body text-body-sm text-on-surface-variant">Nothing here yet.</p>
          )}
        </section>
      )}
    </div>
  );
}
