CREATE TABLE town_events (
  id TEXT PRIMARY KEY,
  name TEXT,
  created_at INTEGER NOT NULL
);

INSERT INTO town_events VALUES ('doodle-town', 'Doodle Town', 0);
INSERT OR IGNORE INTO town_events SELECT event, NULL, MIN(created_at) FROM doodle_submissions GROUP BY event;
INSERT OR IGNORE INTO town_events SELECT event, NULL, 0 FROM event_screen_settings;
