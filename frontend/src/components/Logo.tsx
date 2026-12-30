/** The "27" mark. Pass a heavier stroke at small sizes so the lines stay visible. */
export default function Logo({ className = '', stroke = 10 }: { className?: string; stroke?: number }) {
  return (
    <svg viewBox="200 180 720 720" className={`shrink-0 rounded bg-primary ${className}`} aria-hidden="true">
      <path d="M438 770H291V639L497 523C532 503 553 468 553 428C553 363 496 310 426 310H291V452H656L489 770H662L829 452V310H553" fill="none" stroke="#FFFFFF" strokeWidth={stroke} strokeMiterlimit="10" />
    </svg>
  );
}
