CREATE TABLE user (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  github_id INTEGER UNIQUE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- Only hashes of session and sign-in tokens are stored.
CREATE TABLE session (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE login_token (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  ip TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX login_token_email ON login_token (email, created_at);
CREATE INDEX login_token_ip ON login_token (ip, created_at);

CREATE TABLE tournament (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  start_on TEXT,
  end_on TEXT,
  meta TEXT NOT NULL DEFAULT '{}',
  is_public INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX tournament_user ON tournament (user_id);

CREATE TABLE venue (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL REFERENCES tournament (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  seq INTEGER NOT NULL
);
CREATE INDEX venue_tournament ON venue (tournament_id);

CREATE TABLE participant (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL REFERENCES tournament (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  seq INTEGER NOT NULL
);
CREATE INDEX participant_tournament ON participant (tournament_id);

CREATE TABLE stage (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL REFERENCES tournament (id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('round_robin', 'elimination', 'upper_lower')),
  best_of INTEGER NOT NULL DEFAULT 1,
  winner_count INTEGER NOT NULL DEFAULT 1,
  rules TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX stage_tournament ON stage (tournament_id);

-- "group" is a reserved word.
CREATE TABLE pool (
  id TEXT PRIMARY KEY,
  stage_id TEXT NOT NULL REFERENCES stage (id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  name TEXT NOT NULL,
  winner_count INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX pool_stage ON pool (stage_id);

CREATE TABLE pool_participant (
  pool_id TEXT NOT NULL REFERENCES pool (id) ON DELETE CASCADE,
  participant_id TEXT NOT NULL REFERENCES participant (id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  PRIMARY KEY (pool_id, participant_id)
) WITHOUT ROWID;
CREATE INDEX pool_participant_participant ON pool_participant (participant_id);

CREATE TABLE match (
  id TEXT PRIMARY KEY,
  stage_id TEXT NOT NULL REFERENCES stage (id) ON DELETE CASCADE,
  pool_id TEXT NOT NULL REFERENCES pool (id) ON DELETE CASCADE,
  bracket TEXT NOT NULL CHECK (bracket IN ('main', 'upper', 'lower', 'final')),
  round INTEGER NOT NULL,
  position INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  left_id TEXT REFERENCES participant (id) ON DELETE SET NULL,
  right_id TEXT REFERENCES participant (id) ON DELETE SET NULL,
  -- {matchId, take}: the match whose winner or loser fills the slot
  left_feed TEXT,
  right_feed TEXT,
  if_needed INTEGER NOT NULL DEFAULT 0,
  best_of INTEGER NOT NULL,
  games TEXT NOT NULL DEFAULT '[]',
  forfeit TEXT CHECK (forfeit IN ('left', 'right')),
  -- Wall-clock time at the venue: YYYY-MM-DDTHH:mm
  start_at TEXT,
  end_at TEXT,
  venue_id TEXT REFERENCES venue (id) ON DELETE SET NULL
);
CREATE INDEX match_stage ON match (stage_id);
CREATE INDEX match_pool ON match (pool_id);
CREATE INDEX match_left ON match (left_id);
CREATE INDEX match_right ON match (right_id);
CREATE INDEX match_venue ON match (venue_id);
