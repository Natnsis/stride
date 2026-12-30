import { colors, type ColorId } from '../colors';

interface Props {
  person: { name: string; avatar: string | null; color?: ColorId };
  /** For places where the name is not written beside it. */
  labelled?: boolean;
  /** On the dark race scene, the ring uses the bright version of the color. */
  dark?: boolean;
  size?: string;
}

/** Photo, or initials when there is none. */
export default function Avatar({ person, labelled = false, dark = false, size = 'w-8 h-8 text-[11px]' }: Props) {
  const { name, avatar, color } = person;
  const ring = color && { borderColor: dark ? colors[color].glow : colors[color].solid };
  const shape = `${size} shrink-0 rounded-full border-2 border-outline-variant`;
  if (avatar) return <img src={avatar} alt={labelled ? name : ''} title={labelled ? name : undefined} className={`${shape} object-cover`} style={ring} />;
  return (
    <span
      role={labelled ? 'img' : undefined}
      aria-label={labelled ? name : undefined}
      aria-hidden={labelled ? undefined : true}
      title={labelled ? name : undefined}
      className={`${shape} inline-flex items-center justify-center bg-surface-container text-on-surface font-label font-semibold`}
      style={ring}
    >
      {name.split(/\s+/).map((w) => [...w][0]).slice(0, 2).join('').toUpperCase()}
    </span>
  );
}
