import { colorIds, colors } from '../colors';
import { useStore } from '../store';
import Icon from './Icon';

export default function ColorPicker() {
  const { me, setColor, group } = useStore();
  const { color } = me;
  return (
    <fieldset className="flex flex-col gap-gutter-sm">
      <legend className="font-label text-label-md mb-gutter-sm">
        Your color: {colors[color].name}
      </legend>
      <div className="grid grid-cols-6 sm:grid-cols-8 gap-gutter-sm">
        {colorIds.map((id) => {
          const sharedWith = group?.others.find((p) => p.color === id);
          return (
            <label key={id} title={sharedWith ? `${colors[id].name}, used by ${sharedWith.name}` : colors[id].name} className="relative aspect-square cursor-pointer">
              <input type="radio" name="color" value={id} checked={id === color} onChange={() => setColor(id)} aria-label={colors[id].name} className="peer sr-only" />
              <span
                className="absolute inset-0 rounded-full border border-black/10 peer-checked:ring-2 peer-checked:ring-black peer-checked:ring-offset-2 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-black flex items-center justify-center"
                style={{ background: `linear-gradient(135deg, ${id === 'ink' ? '#444444' : colors[id].glow} 50%, ${colors[id].solid} 50%)` }}
              >
                {id === color && <Icon name="check" className="text-title-lg text-white rounded-full bg-black/60" />}
              </span>
            </label>
          );
        })}
      </div>
      <p className="font-body text-body-sm text-on-surface-variant">Colors the whole app, your tower and your side of the race. Everyone in your group sees it.</p>
    </fieldset>
  );
}
