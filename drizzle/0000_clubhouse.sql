CREATE TABLE profiles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  location TEXT NOT NULL,
  audience TEXT NOT NULL CHECK (audience IN ('campus', 'open')),
  kind TEXT NOT NULL CHECK (kind IN ('workshop', 'meetup', 'competition')),
  capacity INTEGER CHECK (capacity IS NULL OR capacity > 0)
);
--> statement-breakpoint
CREATE TABLE rsvps (
  event_id TEXT NOT NULL,
  viewer_id TEXT NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (event_id, viewer_id)
);
--> statement-breakpoint
CREATE TABLE ratings (
  player_id TEXT NOT NULL,
  category TEXT NOT NULL,
  practice INTEGER NOT NULL CHECK (practice IN (0, 1)),
  rating INTEGER NOT NULL DEFAULT 1200,
  matches INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  delta INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (player_id, category, practice)
);
--> statement-breakpoint
CREATE TABLE matches (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  winner_id TEXT NOT NULL,
  loser_id TEXT NOT NULL CHECK (winner_id != loser_id),
  reporter_id TEXT NOT NULL CHECK (reporter_id IN (winner_id, loser_id)),
  practice INTEGER NOT NULL CHECK (practice IN (0, 1)),
  status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'cancelled')),
  date TEXT NOT NULL,
  delta INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX matches_by_category ON matches (category, status, date DESC);
--> statement-breakpoint
CREATE UNIQUE INDEX one_pending_match_per_pair ON matches (
  category,
  CASE WHEN winner_id < loser_id THEN winner_id ELSE loser_id END,
  CASE WHEN winner_id < loser_id THEN loser_id ELSE winner_id END,
  practice
) WHERE status = 'pending';
--> statement-breakpoint
CREATE TRIGGER apply_confirmed_match
AFTER UPDATE OF status ON matches
WHEN OLD.status = 'pending' AND NEW.status = 'confirmed'
BEGIN
  UPDATE ratings
  SET rating = rating + NEW.delta, matches = matches + 1, wins = wins + 1, delta = NEW.delta
  WHERE player_id = NEW.winner_id AND category = NEW.category AND practice = NEW.practice;
  UPDATE ratings
  SET rating = rating - NEW.delta, matches = matches + 1, delta = -NEW.delta
  WHERE player_id = NEW.loser_id AND category = NEW.category AND practice = NEW.practice;
END;
--> statement-breakpoint
CREATE TABLE records (
  id TEXT PRIMARY KEY,
  viewer_id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  time_ms INTEGER NOT NULL CHECK (time_ms > 0),
  video_url TEXT,
  description TEXT NOT NULL,
  date TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX records_by_category ON records (category, time_ms, date);
--> statement-breakpoint
CREATE TABLE algorithms (
  id TEXT PRIMARY KEY,
  viewer_id TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  sequence TEXT NOT NULL,
  author TEXT NOT NULL,
  description TEXT NOT NULL,
  date TEXT NOT NULL
);
