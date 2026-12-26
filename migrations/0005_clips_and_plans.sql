-- Lecture clips, dubbed into the learner's language. Times are milliseconds. A deleted clip keeps its length, so nobody's limit starts again.
CREATE TABLE clips (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  name TEXT NOT NULL,
  language TEXT NOT NULL,
  seconds REAL NOT NULL,
  status TEXT NOT NULL,
  job_id TEXT,
  words TEXT NOT NULL DEFAULT '',
  made_at INTEGER NOT NULL,
  claimed_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX clips_person ON clips (person_id, made_at);
-- One planned week for each person. A new one takes its place.
CREATE TABLE plans (
  person_id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  made_at INTEGER NOT NULL,
  conversation TEXT,
  turn TEXT,
  plan TEXT
);
