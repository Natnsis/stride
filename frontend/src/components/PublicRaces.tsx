import { useState } from 'react';
import { colors } from '../colors';
import { MAX_PARTICIPANTS } from '../types';
import { sum, usd } from '../format';
import { landmarks } from '../landmarks';
import { useStore } from '../store';
import Modal from './Modal';
import { RaceScene, RaceTowers } from './RaceScene';
import Tower from './Tower';

const k = (n: number, digits = 0) => `$${(n / 1000).toFixed(digits)}k`;

export default function PublicRaces() {
  const { me, publicGroups, group: myGroup, friends, isFriendRequested, requestJoin, cancelJoin, requestFriend, cancelFriend } = useStore();
  const [selected, setSelected] = useState<{ groupId: string; memberId: string } | null>(null);

  const groups = publicGroups.map((g) => {
    const totals = g.members.map((m) => m.total);
    return { ...g, racers: g.members, total: sum(totals), top: Math.max(...totals, 1) };
  });
  const tallest = Math.max(...groups.map((g) => g.top), 1);
  const open = groups.find((g) => g.id === selected?.groupId);
  const member = open?.racers.find((r) => r.id === selected?.memberId);

  function joinControl(g: (typeof groups)[number]) {
    if (myGroup || g.isMine) return null;
    if (g.isFull) return <p className="font-body text-body-sm text-on-surface-variant">This group is full.</p>;
    if (g.requested) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <p role="status" className="font-body text-body-sm text-on-surface-variant">Waiting for the admin to approve.</p>
          <button type="button" onClick={() => cancelJoin(g.id)} className="btn-secondary py-gutter-sm">Cancel request</button>
        </div>
      );
    }
    return <button type="button" onClick={() => requestJoin(g.id)} aria-label={`Request to join ${g.name}`} className="btn-primary py-gutter-sm self-start">Request to join</button>;
  }

  function friendControl(id: string) {
    if (id === me.id) return null;
    if (friends.some((f) => f.id === id)) return <span className="font-label text-label-md">Friends</span>;
    if (isFriendRequested(id)) return <button type="button" onClick={() => cancelFriend(id)} className="btn-secondary py-gutter-sm">Cancel friend request</button>;
    return <button type="button" onClick={() => requestFriend(id)} className="btn-primary py-gutter-sm">Add friend</button>;
  }

  return (
    <section className="panel overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-gutter-sm p-gutter-md sm:p-gutter-lg border-b border-outline-variant">
        <div>
          <h2 className="font-headline text-title-lg">Public Group Races</h2>
          <p className="font-body text-body-sm text-on-surface-variant">Totals for the last 90 days. Press a tower to add someone as a friend.</p>
        </div>
        <span className="chip bg-surface-container-low">{groups.length} Public {groups.length === 1 ? 'Group' : 'Groups'}</span>
      </header>

      {groups.length === 0 && <p className="p-gutter-md sm:p-gutter-lg font-body text-body-sm text-on-surface-variant">No group is sharing its race yet.</p>}
      {/* The 1px gaps show the grey behind the cells, which draws the separator lines. */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-outline-variant">
        {groups.map((g) => (
          <article key={g.id} className="bg-surface-container-lowest p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md md:last:odd:col-span-2">
            <div className="flex items-center justify-between gap-gutter-sm">
              <div>
                <h3 className="font-label text-label-lg">{g.name}{g.isMine && <span className="font-body text-body-sm text-on-surface-variant"> (your group)</span>}</h3>
                <p className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                  {g.racers.length} / {MAX_PARTICIPANTS} · Avg {k(g.total / g.racers.length, 1)}
                </p>
              </div>
              <span className="font-mono text-mono-md tabular-nums">{usd(g.total)}</span>
            </div>
            <div className="flex">
              {g.racers.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelected({ groupId: g.id, memberId: r.id })}
                  aria-label={`${r.name}, ${landmarks[r.tower].name}, ${usd(r.total)}`}
                  className="flex-1 min-w-0 h-36 flex flex-col items-center justify-end rounded pb-gutter-xs hover:bg-surface-container-low transition-colors duration-state-change"
                >
                  <Tower style={r.tower} color={r.color} height={(84 * r.total) / tallest} />
                  <span className="mt-gutter-xs font-label text-label-md" style={{ color: colors[r.color].solid }}>{r.name.split(' ')[0]}</span>
                  <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">{k(r.total)}</span>
                </button>
              ))}
            </div>
            {joinControl(g)}
          </article>
        ))}
      </div>

      {open && member && (
        <Modal title={open.name} wide onClose={() => setSelected(null)}>
          <RaceScene className="[--tower-cap:240px]">
            <RaceTowers racers={open.racers} fullHeight={open.top} onPress={(r) => setSelected({ groupId: open.id, memberId: r.id })} />
          </RaceScene>
          <div role="group" aria-label="Participant" className="flex flex-wrap gap-gutter-xs">
            {open.racers.map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={r.id === member.id}
                onClick={() => setSelected({ groupId: open.id, memberId: r.id })}
                className="btn-secondary py-gutter-sm aria-pressed:text-white"
                style={r.id === member.id ? { background: colors[r.color].solid, borderColor: colors[r.color].solid } : { borderColor: colors[r.color].solid }}
              >
                {r.name}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <p className="font-body text-body-sm text-on-surface-variant" aria-live="polite">
            {colors[member.color].name} {landmarks[member.tower].name} · {usd(member.total)} in the last 90 days
            </p>
            {friendControl(member.id)}
          </div>
          <p className="font-body text-body-sm text-on-surface-variant">Only totals are shared outside a group. Entries and proofs stay inside it.</p>
        </Modal>
      )}
    </section>
  );
}
