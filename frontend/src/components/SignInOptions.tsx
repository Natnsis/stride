import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { useSession } from '../store';
import Icon from './Icon';

interface Attempt {
  attempt: string;
  link: string;
  /** Time in milliseconds after which the link no longer works. */
  expiresAt: number;
  /** True once the person has gone to the bot, so the code field is shown. */
  opened: boolean;
}

/** Kept in storage because phones often close the page while Telegram is open. */
const KEY = 'stride-sign-in';

function savedAttempt(): Attempt | null {
  try {
    const saved: Attempt | null = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return saved && saved.opened && saved.expiresAt > Date.now() ? saved : null;
  } catch {
    return null;
  }
}

function TelegramSignIn() {
  const { refresh } = useSession();
  const [current, setCurrent] = useState(savedAttempt);
  const [round, setRound] = useState(0);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // The link is fetched ahead of the press, because phones block pages that open after a wait.
  useEffect(() => {
    if (current?.opened) return;
    let isLatest = true;
    let timer: number;
    api<{ attempt: string; link: string; seconds: number }>('POST', '/auth/telegram/start').then(
      ({ attempt, link, seconds }) => {
        if (!isLatest) return;
        setCurrent({ attempt, link, expiresAt: Date.now() + seconds * 1000, opened: false });
        timer = window.setTimeout(() => setRound((n) => n + 1), seconds * 500);
      },
      (problem: Error) => isLatest && setError(problem.message),
    );
    return () => {
      isLatest = false;
      clearTimeout(timer);
    };
  }, [round, current?.opened]);

  function open() {
    if (!current) return;
    // The bot gives five more minutes once it has sent a code.
    const next = { ...current, opened: true, expiresAt: current.expiresAt + 5 * 60_000 };
    localStorage.setItem(KEY, JSON.stringify(next));
    setCurrent(next);
    setError('');
  }

  function restart(message = '') {
    localStorage.removeItem(KEY);
    setCurrent(null);
    setCode('');
    setError(message);
  }

  async function verify(value: string) {
    if (busy || !current) return;
    setBusy(true);
    setError('');
    try {
      await api('POST', '/auth/telegram/verify', { attempt: current.attempt, code: value });
      localStorage.removeItem(KEY);
      await refresh();
    } catch (problem) {
      const { status, message } = problem as ApiError;
      if (status === 410) restart(message);
      else setError(message);
      setCode('');
    }
    setBusy(false);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void verify(code);
  }

  const problem = error && <p role="alert" className="font-body text-body-sm font-semibold">{error}</p>;

  if (!current?.opened) {
    return (
      <div className="w-full flex flex-col items-center gap-gutter-sm">
        {current ? (
          <a href={current.link} target="_blank" rel="noopener" onClick={open} className="btn-primary w-full py-gutter-sm">
            <Icon name="telegram" className="text-title-md" />
            Continue with Telegram
          </a>
        ) : (
          <button type="button" disabled={!error} onClick={() => { setError(''); setRound((n) => n + 1); }} className="btn-primary w-full py-gutter-sm disabled:opacity-40">
            <Icon name="telegram" className="text-title-md" />
            {error ? 'Try again' : 'Continue with Telegram'}
          </button>
        )}
        {problem}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="w-full flex flex-col gap-gutter-md text-left">
      <p className="font-body text-body-sm text-on-surface-variant">Press Start in the Stride bot. It sends you a 6-digit code.</p>
      <label className="flex flex-col gap-gutter-xs">
        <span className="font-label text-label-md">Code from Telegram</span>
        <input
          className="field text-center tracking-[0.4em]"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          required
          pattern="[0-9]{6}"
          title="6 digits"
          value={code}
          readOnly={busy}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
            setCode(digits);
            if (digits.length === 6 && digits !== code) void verify(digits);
          }}
        />
      </label>
      {problem}
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <button type="button" onClick={() => restart()} className="btn-secondary">Start again</button>
        <a href={current.link} target="_blank" rel="noopener" className="btn-secondary">Open Telegram</a>
      </div>
    </form>
  );
}

export default function SignInOptions() {
  const { refresh } = useSession();
  const [options, setOptions] = useState<{ telegram: boolean; devLogin: boolean }>();
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');

  useEffect(() => {
    api<NonNullable<typeof options>>('GET', '/auth/options').then(setOptions, (problem: Error) => setError(problem.message));
  }, []);

  async function devSignIn(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await api('POST', '/auth/dev', { email, name: email.split('@')[0] });
      await refresh();
    } catch (problem) {
      setError((problem as Error).message);
    }
  }

  return (
    <div className="w-full flex flex-col items-center gap-gutter-lg">
      {options?.telegram && <TelegramSignIn />}
      {options?.devLogin && (
        <form onSubmit={devSignIn} className="w-full flex flex-col gap-gutter-sm text-left pt-gutter-md border-t border-outline-variant">
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md">Email (local testing only)</span>
            <input className="field" type="email" required autoComplete="email" placeholder="maya@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button type="submit" className="btn-secondary py-gutter-sm">Sign in</button>
        </form>
      )}
      {options && !options.telegram && !options.devLogin && <p className="font-body text-body-sm">Sign-in is not set up yet.</p>}
      {error && <p role="alert" className="font-body text-body-sm font-semibold">{error}</p>}
    </div>
  );
}
