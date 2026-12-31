-- The only table the site uses: the football game's top scores. Run it once on a new database.
CREATE TABLE IF NOT EXISTS scores (
  id          uuid        PRIMARY KEY, -- the run it came from, so one run can't be saved twice
  mode        text        NOT NULL CHECK (mode IN ('easy', 'hard')),
  initials    text        NOT NULL CHECK (initials ~ '^[A-Z]{3}$'),
  score       integer     NOT NULL CHECK (score > 0),
  touchdowns  smallint    NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS scores_top ON scores (mode, score DESC, created_at);
