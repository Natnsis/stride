import { useState, type ChangeEvent, type FormEvent } from 'react';
import { makeAvatar } from '../avatar';
import Avatar from '../components/Avatar';
import ColorPicker from '../components/ColorPicker';
import Icon from '../components/Icon';
import InstallApp from '../components/InstallApp';
import PageTitle from '../components/PageTitle';
import PublicRaces from '../components/PublicRaces';
import Tower from '../components/Tower';
import { landmarks } from '../landmarks';
import Switch from '../components/Switch';
import { useStore } from '../store';
import { MAX_PARTICIPANTS } from '../types';

const muted = 'font-body text-body-sm text-on-surface-variant';

function Profile() {
  const { me, setAvatar, setName, signOut } = useStore();
  const [draft, setDraft] = useState(me.name);
  const [nameError, setNameError] = useState('');
  const [saved, setSaved] = useState(false);
  const [photoError, setPhotoError] = useState('');

  async function changePhoto(e: ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setPhotoError('');
    try {
      await setAvatar(await makeAvatar(file));
    } catch (problem) {
      setPhotoError((problem as Error).message);
    }
    input.value = ''; // Lets the same file be chosen again.
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    setNameError('');
    try {
      await setName(draft.trim());
      setSaved(true);
    } catch (problem) {
      setNameError((problem as Error).message);
    }
  }

  return (
    <section className="panel p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md">
      <header className="flex items-center justify-between pb-gutter-sm border-b border-outline-variant">
        <h2 className="font-headline text-title-lg">Participant Profile</h2>
        <label className="relative shrink-0 cursor-pointer rounded-full focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary" title="Change photo">
          <input type="file" accept="image/*" aria-label="Change profile photo" onChange={changePhoto} className="sr-only" />
          <span className="block"><Avatar person={me} size="w-16 h-16 text-title-md" /></span>
          <span className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-primary text-on-primary border-2 border-surface-container-lowest inline-flex items-center justify-center">
            <Icon name="camera" className="text-body-md" />
          </span>
        </label>
      </header>
      {photoError && <p role="alert" className="font-body text-body-sm font-semibold">{photoError}</p>}
      <form onSubmit={submit} className="flex flex-col gap-gutter-md">
        <label className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md">Display name</span>
          <input
            className="field"
            required
            maxLength={60}
            pattern=".*\S.*"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setSaved(false);
            }}
          />
        </label>
        <div className="flex items-center justify-between py-gutter-xs border-b border-outline-variant/60">
          <span className="font-label text-label-md">Your tower</span>
          <span className="flex items-center gap-gutter-sm font-body text-body-sm text-on-surface-variant">
            {landmarks[me.tower].name}
            <Tower style={me.tower} color={me.color} height={32} />
          </span>
        </div>
        <div className="flex items-center justify-between gap-gutter-sm py-gutter-xs">
          <div className="min-w-0">
            <p className="font-label text-label-md">Telegram</p>
            <p className="font-mono text-mono-sm text-on-surface-variant truncate">{me.phone ?? 'Test account'}</p>
          </div>
          <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-sm bg-success-container text-on-success-container font-label text-label-sm shrink-0">
            <Icon name="check-circle" className="text-body-md" />
            Connected
          </span>
        </div>
        <div className="flex items-center justify-between gap-gutter-sm pt-gutter-md border-t border-outline-variant">
          <button type="button" onClick={signOut} className="btn-secondary">Sign out</button>
          <span role="status" className="font-body text-body-sm text-success">{nameError || (saved && 'Profile saved.')}</span>
          <button type="submit" className="btn-primary">Save profile</button>
        </div>
      </form>
    </section>
  );
}

function CurrentGroup() {
  const { me, group, leaveGroup, togglePublic, removeMember } = useStore();
  const [copied, setCopied] = useState(false);

  if (!group) {
    return (
      <article className="panel p-gutter-md sm:p-gutter-lg">
        <h2 className="font-headline text-title-lg">No group yet</h2>
        <p className={muted}>Create one, join with an invite code, or request to join a public group further down.</p>
      </article>
    );
  }

  const { members } = group;
  const { inviteCode } = group;

  async function copy() {
    try {
      await navigator.clipboard.writeText(inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard access was refused; the code is still visible to copy by hand.
    }
  }

  function remove(id: string, member: string) {
    if (window.confirm(`Remove ${member} from ${group!.name}?`)) void removeMember(id);
  }

  function leave() {
    if (window.confirm(`Leave ${group!.name}? You will be in Solo mode until you join another group.${group!.isAdmin && group!.others.length ? ` ${group!.members.find((m) => m.id !== me.id)!.name} becomes the owner.` : ''}`)) void leaveGroup();
  }

  return (
    <article className="panel p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md">
      <header className="flex flex-wrap items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
        <div>
          <h2 className="font-headline text-title-lg">{group.name}</h2>
          <p className={muted}>Up to {MAX_PARTICIPANTS} participants · 1 group at a time</p>
        </div>
        <span className="chip bg-surface-container-low">
          {members.length} / {MAX_PARTICIPANTS}{members.length === MAX_PARTICIPANTS && ' full'}
        </span>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md py-gutter-xs">
        <div>
          <p className="font-label text-label-md">Public race visibility</p>
          <p className={muted}>{group.isPublic ? 'Everyone on Stride sees names, towers and totals' : 'Hidden from Public Group Races'}</p>
        </div>
        {group.isAdmin ? <Switch label="Share publicly" checked={group.isPublic} onChange={togglePublic} /> : <span className={muted}>Set by the group owner</span>}
      </div>
      <ul className="divide-y divide-outline-variant border-t border-outline-variant">
        {members.map((m) => (
          <li key={m.id} className="py-gutter-sm flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              <Avatar person={m} />
              <div>
                <p className="font-label text-label-md">
                  {m.name} {m.id === me.id && <span className="font-mono text-mono-sm text-primary">(You)</span>}
                </p>
                <p className={muted}>{m.isAdmin ? 'Group Owner' : 'Participant'} · Joined {m.joined}</p>
              </div>
            </div>
            <div className="flex items-center gap-gutter-md">
              {group.isAdmin && m.id !== me.id && (
                <button type="button" aria-label={`Remove ${m.name}`} onClick={() => remove(m.id, m.name)} className="btn-secondary">Remove</button>
              )}
              <span title={landmarks[m.tower].name}><Tower style={m.tower} color={m.color} height={32} /></span>
            </div>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-outline-variant">
        <div className="flex items-center gap-gutter-xs">
          <span className={muted}>Invite code: <span className="font-mono text-on-surface">{inviteCode}</span></span>
          <button type="button" onClick={copy} aria-label={copied ? 'Copied' : 'Copy invite code'} title="Copy invite code" className="btn-icon w-7 h-7">
            <Icon name={copied ? 'check' : 'copy'} className="text-body-sm" />
          </button>
        </div>
        <button type="button" onClick={leave} className="btn-secondary text-error hover:bg-error-container">Leave group</button>
      </div>
    </article>
  );
}

function JoinGroup() {
  const { group, joinByCode } = useStore();
  const [code, setCode] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = code.trim();
    if (!value) return setFeedback({ ok: false, text: 'Enter an invite code first.' });
    try {
      setFeedback({ ok: true, text: await joinByCode(value) });
      setCode('');
    } catch (problem) {
      setFeedback({ ok: false, text: (problem as Error).message });
    }
  }

  return (
    <article className="panel p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md">
      <header>
        <h2 className="font-headline text-title-lg">{group ? 'Join Another Group' : 'Join a Group'}</h2>
        {group && <p className={muted}>Joining a new group automatically leaves {group.name}.</p>}
      </header>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-gutter-sm">
        <label className="flex-1 min-w-[200px] flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md">Group invite code</span>
          <input className="field font-mono" placeholder="e.g. RACE-7KQ2M-X4TPW" value={code} onChange={(e) => setCode(e.target.value)} />
        </label>
        <button type="submit" className="btn-primary py-gutter-sm">{group ? 'Leave & join group' : 'Join group'}</button>
      </form>
      <p role="status" className={`font-body text-body-sm empty:hidden ${feedback?.ok ? 'text-success' : 'text-error'}`}>{feedback?.text}</p>
    </article>
  );
}

function CreateGroup() {
  const { group, createGroup } = useStore();
  const [name, setName] = useState('');
  const [isPublic, setPublic] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (group) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setError('');
    try {
      await createGroup(name.trim(), isPublic);
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  }

  return (
    <article className="panel p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md">
      <header>
        <h2 className="font-headline text-title-lg">Create a Group</h2>
        <p className={muted}>You become its owner and get a code to invite up to {MAX_PARTICIPANTS - 1} people.</p>
      </header>
      <form onSubmit={submit} className="flex flex-col gap-gutter-md">
        <label className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md">Group name</span>
          <input className="field" required maxLength={60} pattern=".*\S.*" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <Switch label="Share publicly" checked={isPublic} onChange={() => setPublic(!isPublic)} />
          <button type="submit" disabled={busy} className="btn-primary py-gutter-sm disabled:opacity-40">Create group</button>
        </div>
        <p className={muted}>Sharing shows names, towers and totals to everyone on Stride. Entries and proofs stay in the group.</p>
        {error && <p role="alert" className="font-body text-body-sm font-semibold">{error}</p>}
      </form>
    </article>
  );
}

function Friends() {
  const { friends } = useStore();
  return (
    <section className="panel p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-sm">
      <h2 className="font-headline text-title-lg">Friends</h2>
      {friends.length ? (
        <ul className="divide-y divide-outline-variant border-t border-outline-variant">
          {friends.map((f) => (
            <li key={f.id} className="py-gutter-sm flex items-center gap-gutter-sm font-label text-label-md"><Avatar person={f} />{f.name}</li>
          ))}
        </ul>
      ) : (
        <p className={muted}>Press a tower in Public Group Races to add someone.</p>
      )}
    </section>
  );
}

export default function GroupSettings() {
  return (
    <>
      <PageTitle title="Group & Profile" badge="1 Group Max">
        Manage your profile, public race visibility, or switch to another group.
      </PageTitle>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        <div className="lg:col-span-5 flex flex-col gap-gutter-md">
          <Profile />
          <section className="panel p-gutter-md sm:p-gutter-lg"><ColorPicker /></section>
          <Friends />
          <InstallApp />
        </div>
        <div className="lg:col-span-7 flex flex-col gap-gutter-md">
          <CurrentGroup />
          <CreateGroup />
          <JoinGroup />
        </div>
      </div>
      <PublicRaces />
    </>
  );
}
