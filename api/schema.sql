-- BLOB columns are encrypted (see vault.go). *_index columns are keyed fingerprints for lookups.

CREATE TABLE IF NOT EXISTS key_check (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  sealed BLOB NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  sign_in_index TEXT NOT NULL UNIQUE,
  -- Name and phone.
  profile BLOB NOT NULL,
  tower TEXT NOT NULL,
  color TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS avatars (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data BLOB NOT NULL,
  version INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY,
  name BLOB NOT NULL,
  invite_code BLOB NOT NULL,
  invite_index TEXT NOT NULL UNIQUE,
  is_public INTEGER NOT NULL DEFAULT 0,
  admin_id TEXT NOT NULL REFERENCES users(id)
) STRICT;

-- user_id is the key, so nobody can be in two groups.
CREATE TABLE IF NOT EXISTS members (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS members_group ON members(group_id);

CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  visibility TEXT NOT NULL CHECK (visibility IN ('approved', 'private')),
  -- Date, name, reason and amount.
  data BLOB NOT NULL,
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS entries_user ON entries(user_id);

CREATE TABLE IF NOT EXISTS proofs (
  entry_id TEXT PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
  -- File name and type.
  info BLOB NOT NULL,
  size INTEGER NOT NULL,
  data BLOB NOT NULL
) STRICT;

-- Requests hold only what is still waiting for an answer.
CREATE TABLE IF NOT EXISTS join_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, group_id)
) STRICT;

CREATE TABLE IF NOT EXISTS friendships (
  id TEXT PRIMARY KEY,
  from_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  accepted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS friendships_pair ON friendships(min(from_id, to_id), max(from_id, to_id));

CREATE TABLE IF NOT EXISTS notices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text BLOB NOT NULL,
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS notices_user ON notices(user_id);

-- Sign-ins under way. The browser and the bot each hold a secret, and only fingerprints of them are kept.
CREATE TABLE IF NOT EXISTS login_attempts (
  browser_index TEXT PRIMARY KEY,
  link_index TEXT NOT NULL UNIQUE,
  -- The Telegram account that opened the link.
  telegram_index TEXT,
  code_index TEXT,
  tries INTEGER NOT NULL DEFAULT 0,
  -- Telegram id, name and phone.
  who BLOB,
  expires_at INTEGER NOT NULL
) STRICT;
