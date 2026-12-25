-- The stronger answer in the learner's own language, once for each language asked for: {"hi-IN": "..."}.
ALTER TABLE exchanges ADD COLUMN meaning TEXT NOT NULL DEFAULT '{}';
