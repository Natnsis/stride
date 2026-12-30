import Icon from '../components/Icon';
import Logo from '../components/Logo';
import TelegramSignIn from '../components/TelegramSignIn';

export default function SignIn() {
  return (
    <div className="relative min-h-dvh">
      <div className="relative z-10 min-h-dvh flex flex-col justify-between p-gutter-md sm:p-gutter-lg max-w-4xl mx-auto">
        <header className="bg-surface-container-lowest/95 rounded-md px-gutter-md min-h-14 py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm">
            <Logo className="w-8 h-8" stroke={28} />
            <span className="font-headline text-title-lg">Trio Ledger</span>
            <span className="hidden sm:inline font-body text-body-sm text-on-surface-variant">Private 2027 Accountability</span>
          </div>
          <div className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-sm bg-surface-container-low border border-outline-variant text-on-surface-variant">
            <Icon name="lock" className="text-body-md" />
            <span className="font-label text-label-sm">Invite-only · Max 3 participants</span>
          </div>
        </header>

        <main className="py-gutter-xl flex flex-col items-center">
          <section className="panel w-full max-w-md p-gutter-lg sm:p-gutter-xl flex flex-col items-center text-center gap-gutter-lg">
            <Logo className="w-20 h-20" stroke={14} />
            <div className="flex flex-col gap-gutter-xs">
              <h1 className="font-display text-headline-md">Sign in to Trio Ledger</h1>
              <p className="font-body text-body-md text-on-surface-variant">Track your 2027 income towers side-by-side with your group.</p>
            </div>
            <TelegramSignIn />
            <p className="font-mono text-mono-sm text-on-surface-variant">One group at a time · Max 3 participants</p>
          </section>
        </main>

        <footer className="py-gutter-sm border-t border-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm text-on-surface-variant">
          <span className="font-body text-body-sm">Trio Ledger · Private Web Application</span>
          <span className="font-mono text-mono-sm">v0.2 · Target Period 2027</span>
        </footer>
      </div>
    </div>
  );
}
