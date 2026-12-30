import type { CSSProperties, ReactNode } from 'react';
import skyline from '../assets/skyline.webp';
import { colors, type ColorId } from '../colors';
import { birr } from '../format';
import { landmarks } from '../landmarks';
import { useSession } from '../store';
import type { Entry, TowerStyle } from '../types';
import Avatar from './Avatar';
import { SlicedTower, WholeTower } from './Tower';

/** Keeps a very small total visible. Above this, height is exactly proportional to money. */
const MIN_SCALE = 0.15;
/** Narrowest column, as a share of tower height, so names and totals still fit. */
const MIN_COLUMN = 0.32;

export interface Racer {
  id: string;
  name: string;
  /** Shown under the tower instead of the name. */
  label?: string;
  /** Left out when photos are not shared. */
  avatar?: string | null;
  tower: TowerStyle;
  color: ColorId;
  /** Newest first. Left out when only the total is shared, and the tower is then drawn in one piece. */
  entries?: Entry[];
  total: number;
}

/** Dark foggy skyline. Set `--tower-cap` in `className` to choose the tallest a tower may be. */
export function RaceScene({ className = '', children }: { className?: string; children: ReactNode }) {
  const { color } = useSession();
  return (
    <div className={`on-dark relative isolate overflow-hidden rounded-md bg-inverse-surface text-white p-gutter-md ${className}`}>
      <img src={skyline} alt="" className="absolute inset-0 -z-10 w-full h-full scale-105 object-cover object-[50%_20%]" style={{ filter: `url(#tint-${color}) blur(3px) brightness(0.45)` }} />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-b from-inverse-surface/80 via-glow/15 to-inverse-surface" />
      {children}
    </div>
  );
}

export function RaceTowers({ racers, fullHeight, onPress, className = '' }: { racers: Racer[]; fullHeight: number; onPress: (racer: Racer, entry?: Entry) => void; className?: string }) {
  const columns = racers.map((r) => {
    const scale = Math.max(MIN_SCALE, r.total / fullHeight);
    return { scale, width: Math.max(MIN_COLUMN, landmarks[r.tower].aspect * scale) };
  });
  // Wide landmarks shrink the whole race together, so heights stay comparable.
  const widths = columns.reduce((a, c) => a + c.width, 0);
  const towerMax = `min(var(--tower-cap), calc((100cqw - ${(racers.length - 1) * 16}px) / ${widths}))`;

  return (
    <div className={`[container-type:inline-size] ${className}`}>
      <div
        className="grid items-end justify-center gap-x-4 min-h-[calc(var(--tower-cap)+132px)]"
        style={{ '--tower-max': towerMax, gridTemplateColumns: columns.map((c) => `minmax(0, ${c.width * 10}fr)`).join(' ') } as CSSProperties}
      >
        {racers.map((r, i) => {
          const [first, ...rest] = (r.label ?? r.name).split(' ');
          const { glow } = colors[r.color];
          const isPlain = r.color === 'ink';
          return (
            <div key={r.id} className="relative min-w-0 self-stretch flex flex-col items-center justify-end">
              {/* Lights this person's side of the skyline in their color. */}
              {!isPlain && (
                <div
                  aria-hidden="true"
                  className="absolute -inset-x-6 -top-32 -bottom-12 -z-10 blur-2xl pointer-events-none"
                  style={{ background: `linear-gradient(to top, ${glow}99, ${glow}55 45%, ${glow}18)` }}
                />
              )}
              {!r.entries && r.total > 0 && <WholeTower style={r.tower} color={r.color} scale={columns[i].scale} label={`${r.name}, ${birr(r.total)}`} onPress={() => onPress(r)} />}
              {r.entries && r.entries.length > 0 && <SlicedTower style={r.tower} color={r.color} entries={r.entries} scale={columns[i].scale} onPress={(e) => onPress(r, e)} />}
              <div className="relative w-full border-t-2 pt-gutter-sm flex flex-col items-center gap-gutter-xs" style={{ borderColor: isPlain ? '#FFFFFF66' : glow }}>
                {r.avatar !== undefined && <Avatar dark person={{ ...r, avatar: r.avatar }} />}
                <span className="font-label text-label-md">
                  {first}<span className="hidden sm:inline"> {rest.join(' ')}</span>
                </span>
                <span className="font-display text-[1.0625rem] leading-6 sm:text-headline-lg" style={{ color: glow }}>{birr(r.total)}</span>
                <span className="font-mono text-mono-sm text-white/80 tabular-nums">
                  {!r.entries ? 'Last 90 days' : r.entries[0] ? <>+{birr(r.entries[0].amount)}<span className="sr-only sm:not-sr-only"> latest</span></> : 'No entries'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
