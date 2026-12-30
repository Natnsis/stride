import type { ColorId } from '../colors';
import { sum, birr } from '../format';
import { landmarks } from '../landmarks';
import type { Entry, TowerStyle } from '../types';

/** A landmark photo cut into one slice per entry, oldest at the base. Slice height matches the amount. */
export function SlicedTower({ style, color, entries, scale, onPress }: { style: TowerStyle; color: ColorId; entries: Entry[]; scale: number; onPress: (entry: Entry) => void }) {
  const { src, aspect } = landmarks[style];
  const total = sum(entries.map((e) => e.amount));
  const newestFirst = [...entries].sort((a, b) => b.date.localeCompare(a.date));
  let above = 0;

  return (
    <div className="relative" style={{ height: `calc(var(--tower-max) * ${scale})`, aspectRatio: aspect }}>
      {newestFirst.map((e, i) => {
        const share = e.amount / total;
        const top = above;
        above += share;
        const isTop = i === 0;
        const isBase = i === newestFirst.length - 1;
        // Neighbouring edges share one slope and sit 5px apart, which makes the cut.
        const clipPath = `polygon(${isTop ? '0 0, 100% 0' : '0 6px, 100% 0'}, ${isBase ? '100% 100%, 0 100%' : '100% calc(100% - 5px), 0 calc(100% + 1px)'})`;
        return (
          <button
            key={e.id}
            type="button"
            onClick={() => onPress(e)}
            aria-label={`${e.name}, +${birr(e.amount)}, ${e.date}`}
            className="tower-slice group absolute inset-x-0 focus-visible:outline-none motion-safe:animate-assemble"
            style={{ top: `${top * 100}%`, height: `${share * 100}%`, animationDelay: `${(newestFirst.length - 1 - i) * 45}ms` }}
          >
            <span className="absolute inset-0 transition-[filter] duration-surface-enter brightness-125 group-hover:brightness-[1.8] group-focus-visible:brightness-200" style={{ clipPath }}>
              <img src={src} alt="" draggable={false} className="absolute left-0 w-full max-w-none" style={{ height: `${100 / share}%`, top: `${(-top / share) * 100}%`, filter: `url(#tint-${color})` }} />
            </span>
            <span className="tower-slice-label absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-sm bg-black/75 px-1 font-label text-[11px] leading-[14px] font-semibold text-white tabular-nums whitespace-nowrap group-hover:bg-white group-hover:text-black group-focus-visible:bg-white group-focus-visible:text-black">
              +{birr(e.amount)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** A landmark in one piece, for people whose entries are not shared. */
export function WholeTower({ style, color, scale, label, onPress }: { style: TowerStyle; color: ColorId; scale: number; label: string; onPress: () => void }) {
  const { src, aspect } = landmarks[style];
  return (
    <button type="button" aria-label={label} onClick={onPress} className="block focus-visible:outline-white motion-safe:animate-assemble" style={{ height: `calc(var(--tower-max) * ${scale})`, aspectRatio: aspect }}>
      <img src={src} alt="" draggable={false} className="w-full h-full" style={{ filter: `url(#tint-${color}) brightness(1.25)` }} />
    </button>
  );
}

/** The whole landmark, for small previews. */
export default function Tower({ style, color, height }: { style: TowerStyle; color: ColorId; height: number }) {
  const { src, aspect } = landmarks[style];
  return <img src={src} alt="" className="max-w-none" style={{ height, width: height * aspect, filter: `url(#tint-${color}) contrast(1.1)` }} />;
}
