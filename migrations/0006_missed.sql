-- Parts of a drawing that an English answer left out, kept until a later answer covers them. One row for each question a person was marked on.
-- `parts` is [{"id", "label"}], and `board` is the drawing they belong to. `due_at` is milliseconds.
CREATE TABLE missed (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people (id),
  session_id TEXT NOT NULL REFERENCES sessions (id),
  question TEXT NOT NULL,
  topic TEXT NOT NULL,
  board TEXT NOT NULL,
  explanation TEXT NOT NULL DEFAULT '',
  parts TEXT NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0,
  due_at INTEGER NOT NULL,
  UNIQUE (person_id, question)
);
CREATE INDEX missed_by_session ON missed (session_id);
