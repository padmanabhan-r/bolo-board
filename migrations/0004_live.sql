-- Live interviews. Only people who came in with the invite code can start one.
ALTER TABLE people ADD COLUMN invited INTEGER NOT NULL DEFAULT 0;
-- One row for each call. Times are milliseconds. `id` is also the session it is saved in.
CREATE TABLE calls (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  made_at INTEGER NOT NULL,
  connected_at INTEGER,
  ended_at INTEGER
);
CREATE INDEX calls_open ON calls (ended_at, made_at);
