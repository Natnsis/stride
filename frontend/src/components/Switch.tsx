export default function Switch({ checked, onChange, label, dark = false }: { checked: boolean; onChange: () => void; label: string; dark?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={onChange} className={`tap whitespace-nowrap inline-flex items-center gap-gutter-sm rounded-sm py-gutter-xs font-label text-label-md ${dark ? 'focus-visible:outline-white' : ''}`}>
      {label}
      <span aria-hidden="true" className={`w-10 h-6 rounded-full border p-0.5 transition-colors duration-state-change ${dark ? (checked ? 'bg-glow border-glow' : 'border-white/60') : checked ? 'bg-primary border-primary' : 'border-outline'}`}>
        <span className={`block w-[18px] h-[18px] rounded-full transition-transform duration-state-change ${checked ? 'translate-x-4' : ''} ${dark ? (checked ? 'bg-black' : 'bg-white') : checked ? 'bg-white' : 'bg-outline'}`} />
      </span>
    </button>
  );
}
