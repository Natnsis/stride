import type { ColorId } from './colors';

export const MAX_PARTICIPANTS = 3;

export type Visibility = 'approved' | 'private';
export type TowerStyle = 'eiffel' | 'bigben' | 'flatiron' | 'pagoda' | 'pisa' | 'skyscraper' | 'arc' | 'louvre';

export interface Entry {
  id: string;
  date: string;
  name: string;
  reason: string;
  visibility: Visibility;
  amount: number;
  proof: { name: string; type: string; size: number; isImage: boolean } | null;
}

export type EntryInput = Omit<Entry, 'id' | 'proof'>;

export interface Person {
  id: string;
  name: string;
  /** People without a photo are shown by their initials. */
  avatar: string | null;
  tower: TowerStyle;
  color: ColorId;
}

export interface Me extends Person {
  phone: string | null;
}

export interface Member extends Person {
  joined: string;
  isAdmin: boolean;
  /** Approved entries only, newest first. */
  entries: Entry[];
}

export interface Group {
  id: string;
  name: string;
  inviteCode: string;
  isPublic: boolean;
  /** True when the signed-in person runs this group. */
  isAdmin: boolean;
  members: Member[];
}

/** People outside a group only see each member's total for the last 90 days. */
export interface PublicGroup {
  id: string;
  name: string;
  isMine: boolean;
  isFull: boolean;
  requested: boolean;
  members: (Omit<Person, 'avatar'> & { total: number })[];
}

export interface Request {
  id: string;
  createdAt: string;
  person: Person;
}

export interface Bell {
  waiting: number;
  joinRequests: Request[];
  friendRequests: Request[];
  notices: { id: string; text: string; read: boolean; createdAt: string }[];
}
