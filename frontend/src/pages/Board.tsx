// The Stitch "Group Board" screen was too large to download, so this layout is
// inferred from the other screens and is not a port of the original.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import ColorPicker from '../components/ColorPicker';
import EntryList from '../components/EntryList';
import IncomeList from '../components/IncomeList';
import Modal from '../components/Modal';
import PageTitle from '../components/PageTitle';
import SideSwitch from '../components/SideSwitch';
import Switch from '../components/Switch';
import { RaceScene, RaceTowers } from '../components/RaceScene';
import { approvedOnly, sum, towerTotal, birr } from '../format';
import { colors } from '../colors';
import { landmarks } from '../landmarks';
import { periods, rangeLabel, windowOf, within, type Period } from '../period';
import { useStore } from '../store';
import { MAX_PARTICIPANTS } from '../types';

type View = 'group' | 'solo';

export default function Board() {
  const { me, entries, group, togglePublic } = useStore();
  const [chosenView, setView] = useState<View>('group');
  const [periodId, setPeriodId] = useState<Period['id']>('quarter');
  const [picking, setPicking] = useState(false);
  const [selected, setSelected] = useState<{ participantId: string; entryId: string } | null>(null);

  const view: View = group ? chosenView : 'solo';
  const period = periods.find((p) => p.id === periodId)!;
  const range = windowOf(period);
  const everyone = view === 'group' ? [{ ...me, entries }, ...group!.others] : [{ ...me, entries }];

  const racers = everyone.map((p) => {
    const shown = within(approvedOnly(p.entries), range).sort((a, b) => b.date.localeCompare(a.date));
    return { ...p, entries: shown, total: towerTotal(shown) };
  });
  const total = sum(racers.map((r) => r.total));
  const previous = sum(everyone.map((p) => towerTotal(within(p.entries, windowOf(period, 1)))));
  const difference = total - previous;

  // Alone there is nobody to compare with, so the tower is measured against the quarter.
  const fullHeight =
    view === 'solo' ? Math.max(towerTotal(within(entries, windowOf(periods[2]))), 1) : Math.max(...racers.map((r) => r.total), 1);

  const open = racers.find((r) => r.id === selected?.participantId);
  const feed = racers.flatMap((r) => r.entries.map((entry) => ({ entry, person: view === 'group' ? r : undefined }))).sort((a, b) => b.entry.date.localeCompare(a.entry.date));

  return (
    <>
      <PageTitle title={view === 'group' ? group!.name : 'Solo mode'} badge={`${view === 'group' ? 'Group' : 'Your'} total: ${birr(total)}`}>
        Each cut is one income entry. Press a piece to see its details.
      </PageTitle>

      <RaceScene className="self-center w-full lg:w-[min(1120px,calc(100vw-64px))] sm:p-gutter-lg [--tower-cap:64vw] sm:[--tower-cap:min(480px,38vw)] [@media(max-height:500px)]:![--tower-cap:200px]">
        <header className="flex items-start justify-between gap-gutter-sm">
          <div>
            <h2 className="font-headline text-title-lg">2027 tower race</h2>
            <p className="font-body text-body-sm text-white/80">{rangeLabel(range)}</p>
            <button type="button" onClick={() => setPicking(true)} className="tap mt-gutter-sm inline-flex items-center gap-gutter-sm rounded border border-white/30 bg-black/60 px-gutter-sm py-gutter-xs font-label text-label-md hover:border-white focus-visible:outline-white">
              <span aria-hidden="true" className="w-4 h-4 rounded-full" style={{ background: colors[me.color].glow }} />
              Your color
            </button>
          </div>
          {view === 'group' && group && (
            <div className="flex flex-col items-end gap-gutter-xs">
              {group.isAdmin ? <Switch dark label="Share publicly" checked={group.isPublic} onChange={togglePublic} /> : <span className="font-label text-label-md">Public race</span>}
              <span className="font-mono text-mono-sm tabular-nums">{racers.length} / {MAX_PARTICIPANTS}</span>
            </div>
          )}
        </header>

        <div className="mt-gutter-md sm:mt-0 flex justify-between gap-gutter-xs">
          <SideSwitch
            label="Towers to show"
            side="left"
            value={view}
            onChange={setView}
            options={[{ id: 'group', label: 'Group', disabled: !group }, { id: 'solo', label: 'Solo' }]}
          />
          <SideSwitch label="Time period" side="right" value={periodId} onChange={setPeriodId} options={periods} />
        </div>

        <RaceTowers
          key={`${view}-${periodId}`}
          className="mt-gutter-lg sm:mx-24"
          racers={racers.map((r) => (r.id === me.id ? { ...r, label: 'You' } : r))}
          fullHeight={fullHeight}
          onPress={(r, e) => setSelected({ participantId: r.id, entryId: e!.id })}
        />
      </RaceScene>

      {!group && (
        <p className="font-body text-body-sm text-on-surface-variant text-center">
          <Link to="/group" className="text-primary underline">Create or find a group</Link> to race alongside others. You can request to join any public group with a free place.
        </p>
      )}

      <section className="panel p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-sm">
        <header className="flex flex-wrap items-end justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
          <div>
            <h2 className="font-headline text-title-lg">{view === 'group' ? 'Group' : 'Your'} income this {period.id}</h2>
            <p className="font-body text-body-sm text-on-surface-variant" aria-live="polite">
              {feed.length} {feed.length === 1 ? 'entry' : 'entries'}, {rangeLabel(range)}
            </p>
          </div>
          <div className="sm:text-right">
            <p className="font-display text-headline-md">{birr(total)}</p>
            {previous > 0 && (
              <p className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                {difference < 0 ? '-' : '+'}{birr(Math.abs(difference))} vs previous {period.id}
              </p>
            )}
          </div>
        </header>
        <IncomeList key={`${view}-${periodId}`} rows={feed} />
        {feed.length === 0 && <p className="font-body text-body-md text-on-surface-variant">No approved income this {period.id}.</p>}
      </section>

      {picking && (
        <Modal title="Choose your color" onClose={() => setPicking(false)}>
          <ColorPicker />
        </Modal>
      )}

      {open && (
        <Modal title={open.name} onClose={() => setSelected(null)}>
          <p className="font-body text-body-sm text-on-surface-variant">
            {colors[open.color].name} {landmarks[open.tower].name} · {birr(open.total)} approved this {period.id}
          </p>
          <EntryList entries={open.entries} currentId={selected?.entryId} />
        </Modal>
      )}
    </>
  );
}
