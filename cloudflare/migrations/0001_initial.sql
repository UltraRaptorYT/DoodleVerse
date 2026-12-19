CREATE TABLE admin_credentials (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  salt TEXT NOT NULL,
  password_hash TEXT NOT NULL
);

CREATE TABLE admin_sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);

CREATE INDEX admin_sessions_expiry ON admin_sessions (expires_at);

CREATE TABLE login_window (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  started_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);

CREATE TABLE event_screen_settings (
  event TEXT PRIMARY KEY,
  settings TEXT NOT NULL CHECK (json_valid(settings))
);

CREATE TABLE doodle_submissions (
  id TEXT PRIMARY KEY,
  event TEXT NOT NULL,
  name TEXT NOT NULL,
  image_key TEXT NOT NULL UNIQUE,
  rig TEXT CHECK (rig IS NULL OR rig = 'humanoid'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'review', 'approved', 'rejected')),
  reason TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  UNIQUE (event, id)
);

CREATE INDEX doodle_submissions_review ON doodle_submissions (event, status, created_at, id);

CREATE TABLE town_publications (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  event TEXT NOT NULL,
  submission_id TEXT NOT NULL UNIQUE,
  FOREIGN KEY (event, submission_id) REFERENCES doodle_submissions (event, id)
);

CREATE INDEX town_publications_event ON town_publications (event, sequence);
