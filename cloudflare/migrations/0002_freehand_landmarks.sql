ALTER TABLE doodle_submissions ADD COLUMN landmarks TEXT CHECK (landmarks IS NULL OR json_valid(landmarks));
