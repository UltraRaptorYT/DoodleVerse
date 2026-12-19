ALTER TABLE doodle_submissions ADD COLUMN control_hash TEXT;

CREATE TABLE town_player_states (
  event TEXT NOT NULL,
  id TEXT NOT NULL,
  motion TEXT CHECK (motion IS NULL OR json_valid(motion)),
  bubble TEXT CHECK (bubble IS NULL OR json_valid(bubble)),
  next_speech_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (event, id)
);
