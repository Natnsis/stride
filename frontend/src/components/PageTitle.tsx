export default function PageTitle({ title, badge, children }: { title: string; badge: string; children: string }) {
  return (
    <div className="flex flex-col items-center text-center gap-gutter-xs">
      <div className="flex flex-wrap items-center justify-center gap-gutter-sm">
        <h1 className="font-headline text-headline-lg">{title}</h1>
        <span className="chip bg-surface-container-lowest">{badge}</span>
      </div>
      <p className="font-body text-body-sm text-on-surface-variant">{children}</p>
    </div>
  );
}
