import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError } from './api';
import { applyTheme, colors, type ColorId } from './colors';
import { landmarks } from './landmarks';
import { MAX_PARTICIPANTS, type Bell, type Entry, type EntryInput, type Group, type Me, type Person, type PublicGroup } from './types';

/** How often to look for new requests and entries while the app is on screen. */
const REFRESH_EVERY = 30_000;
/** Remembered so the app opens in the right color, before any data has loaded. */
const COLOR_KEY = 'stride-color';

interface Data {
  me: Me;
  entries: Entry[];
  group: Group | null;
  publicGroups: PublicGroup[];
  friends: { friends: Person[]; requested: string[] };
  bell: Bell;
}

async function loadAll(): Promise<Data> {
  const [me, entries, group, publicGroups, friends, bell] = await Promise.all([
    api<Me>('GET', '/me'),
    api<Entry[]>('GET', '/entries'),
    api<Group | null>('GET', '/group'),
    api<PublicGroup[]>('GET', '/public-groups'),
    api<Data['friends']>('GET', '/friends'),
    api<Bell>('GET', '/notifications'),
  ]);
  return { me, entries, group, publicGroups, friends, bell };
}

function savedColor(): ColorId {
  const id = localStorage.getItem(COLOR_KEY);
  return id && id in colors ? (id as ColorId) : 'ink';
}

function useStoreValue() {
  /** undefined while loading, null when signed out. */
  const [data, setData] = useState<Data | null | undefined>();
  const [offline, setOffline] = useState(false);
  /** Message about something that went wrong, until it is dismissed. */
  const [problem, setProblem] = useState('');
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const turn = ++latest.current;
    try {
      const next = await loadAll();
      // A newer refresh has started, so this answer may already be out of date.
      if (turn !== latest.current) return;
      setOffline(false);
      setData((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    } catch (error) {
      if (turn !== latest.current) return;
      if (error instanceof ApiError && error.status === 401) {
        setOffline(false);
        setData(null);
      } else {
        setOffline(true);
      }
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onShow = () => {
      if (!document.hidden) void refresh();
    };
    const timer = setInterval(onShow, REFRESH_EVERY);
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('online', onShow);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('online', onShow);
    };
  }, [refresh]);

  const color = data === undefined ? savedColor() : (data?.me.color ?? 'ink');
  useLayoutEffect(() => {
    applyTheme(color);
    localStorage.setItem(COLOR_KEY, color);
  }, [color]);

  /** Makes a change, then loads the result. Throws when the change is refused. */
  async function change<T = void>(method: string, path: string, body?: unknown): Promise<T> {
    try {
      return await api<T>(method, path, body);
    } finally {
      await refresh();
    }
  }

  /** For buttons without their own place for an error: shows it at the top instead. */
  async function press(method: string, path: string, body?: unknown) {
    setProblem('');
    try {
      await change(method, path, body);
    } catch (error) {
      setProblem((error as Error).message);
    }
  }

  return { data, color, offline, problem, clearProblem: () => setProblem(''), refresh, change, press, setData };
}

const StoreContext = createContext<ReturnType<typeof useStoreValue> | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  return <StoreContext.Provider value={useStoreValue()}>{children}</StoreContext.Provider>;
}

/** Connection and sign-in state. Works whether or not someone is signed in. */
export function useSession() {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useSession must be used inside StoreProvider');
  return store;
}

/** Everything about the signed-in person. Only for screens behind the sign-in. */
export function useStore() {
  const { data, change, press, refresh, setData } = useSession();
  if (!data) throw new Error('useStore needs someone to be signed in');
  const { me, entries, publicGroups, friends, bell } = data;
  const group = data.group && { ...data.group, others: data.group.members.filter((m) => m.id !== me.id) };

  return {
    me,
    entries,
    group,
    publicGroups,
    friends: friends.friends,
    bell,
    isFull: !!group && group.members.length >= MAX_PARTICIPANTS,
    isFriendRequested: (id: string) => friends.requested.includes(id),

    setColor: (color: ColorId) => {
      // Shown at once, so trying out colors feels instant.
      setData({ ...data, me: { ...me, color } });
      void press('PATCH', '/me', { color });
    },
    setName: (name: string) => change('PATCH', '/me', { name }),
    setAvatar: (photo: Blob) => change('PUT', '/me/avatar', photo),
    signOut: () => press('POST', '/auth/sign-out'),

    createGroup: (name: string, isPublic: boolean) => change('POST', '/group', { name, isPublic }),
    joinByCode: async (code: string) => {
      const joined = await change<Group>('POST', '/group/join', { code });
      return `Joined ${joined.name}. Your new tower: ${landmarks[joined.members.find((m) => m.id === me.id)!.tower].name}.`;
    },
    leaveGroup: () => press('POST', '/group/leave'),
    togglePublic: () => press('PATCH', '/group', { isPublic: !group?.isPublic }),
    removeMember: (id: string) => press('DELETE', `/group/members/${id}`),
    requestJoin: (id: string) => press('POST', `/public-groups/${id}/request`),
    cancelJoin: (id: string) => press('DELETE', `/public-groups/${id}/request`),
    requestFriend: (id: string) => press('POST', `/friends/${id}`),
    cancelFriend: (id: string) => press('DELETE', `/friends/${id}`),
    answer: (kind: 'join' | 'friend', id: string, reply: 'accept' | 'reject') => press('POST', `/${kind}-requests/${id}/${reply}`),
    markRead: () => (bell.notices.some((n) => !n.read) ? press('POST', '/notifications/read') : Promise.resolve()),

    setVisibility: (id: string, visibility: Entry['visibility']) => press('PATCH', `/entries/${id}`, { visibility }),
    deleteEntry: (id: string) => press('DELETE', `/entries/${id}`),
    /** `proof` is a new file, null to remove the saved one, or undefined to leave it. */
    saveEntry: async (input: EntryInput, id: string | undefined, proof: { file: Blob; name: string } | null | undefined, onSaved: (id: string) => void) => {
      try {
        const saved = await api<Entry>(id ? 'PATCH' : 'POST', id ? `/entries/${id}` : '/entries', input);
        onSaved(saved.id);
        if (proof) await api('PUT', `/entries/${saved.id}/proof?name=${encodeURIComponent(proof.name)}`, proof.file);
        else if (proof === null && saved.proof) await api('DELETE', `/entries/${saved.id}/proof`);
      } finally {
        await refresh();
      }
    },
  };
}
