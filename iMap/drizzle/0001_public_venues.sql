CREATE TABLE venue_administrator (
  slot INTEGER PRIMARY KEY NOT NULL CHECK (slot = 1),
  user_id TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE public_venues (
  id TEXT PRIMARY KEY NOT NULL,
  payload TEXT NOT NULL
);
