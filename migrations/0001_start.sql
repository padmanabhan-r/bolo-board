-- Everyone who has signed in. `subject` is a one-way code made from their Google account number.
CREATE TABLE people (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  picture TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT '',
  goal TEXT NOT NULL DEFAULT '',
  agreed_at TEXT,
  seconds_used REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- A sitting: one conversation with its board. Mode is 'study' or 'interview'.
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people (id),
  mode TEXT NOT NULL,
  language TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX sessions_by_person ON sessions (person_id, updated_at DESC);

-- One thing said and what came back. Words only: recordings are never stored.
CREATE TABLE exchanges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL REFERENCES sessions (id),
  kind TEXT NOT NULL,
  heard TEXT NOT NULL DEFAULT '',
  said TEXT NOT NULL DEFAULT '',
  stronger TEXT NOT NULL DEFAULT '',
  topic TEXT,
  board TEXT,
  marks TEXT,
  sources TEXT,
  area TEXT NOT NULL DEFAULT '',
  score REAL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX exchanges_by_session ON exchanges (session_id, id);

-- Files a learner uploaded, and the passages they were cut into, each with its search vector.
CREATE TABLE files (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people (id),
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  job_id TEXT,
  pages INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX files_by_person ON files (person_id);
CREATE TABLE passages (
  file_id TEXT NOT NULL REFERENCES files (id),
  person_id TEXT NOT NULL,
  n INTEGER NOT NULL,
  text TEXT NOT NULL,
  vector TEXT NOT NULL,
  PRIMARY KEY (file_id, n)
);
CREATE INDEX passages_by_person ON passages (person_id);

-- What lessons have cost so far, in rupees. One row.
CREATE TABLE spending (id INTEGER PRIMARY KEY CHECK (id = 1), rupees REAL NOT NULL DEFAULT 0);
INSERT INTO spending (id) VALUES (1);

-- Wrong invite codes per minute, to stop guessing.
CREATE TABLE wrong_codes (minute INTEGER PRIMARY KEY, count INTEGER NOT NULL);
