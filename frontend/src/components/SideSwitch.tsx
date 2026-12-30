interface Props<T extends string> {
  label: string;
  options: readonly { id: T; label: string; disabled?: boolean }[];
  value: T;
  onChange: (id: T) => void;
  side: 'left' | 'right';
}

/** Vertical list at the edge of the race scene. Becomes a row above the towers on phones. */
export default function SideSwitch<T extends string>({ label, options, value, onChange, side }: Props<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`z-10 flex sm:flex-col sm:absolute sm:top-1/2 sm:-translate-y-1/2 rounded border border-white/30 bg-black/60 p-0.5 ${side === 'left' ? 'sm:left-gutter-lg' : 'sm:right-gutter-lg'}`}
    >
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={o.id === value}
          disabled={o.disabled}
          onClick={() => onChange(o.id)}
          className="tap rounded-sm px-[5px] min-[360px]:px-gutter-sm sm:px-gutter-md py-gutter-sm font-label text-label-md text-white/80 hover:text-white focus-visible:outline-white aria-pressed:bg-glow aria-pressed:text-black disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-state-change"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
