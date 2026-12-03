CREATE TABLE user_venues (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  payload TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX user_venues_owner ON user_venues(owner_id);
--> statement-breakpoint
CREATE TABLE clubs (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  invite_hash TEXT
);
--> statement-breakpoint
CREATE UNIQUE INDEX club_invite_hash ON clubs(invite_hash);
--> statement-breakpoint
CREATE TABLE members (
  club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  lat REAL,
  lng REAL,
  PRIMARY KEY (club_id, user_id)
);
--> statement-breakpoint
CREATE INDEX members_user ON members(user_id);
--> statement-breakpoint
CREATE TABLE comments (
  id TEXT PRIMARY KEY NOT NULL,
  club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  author TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX comments_by_club ON comments(club_id, created_at);
