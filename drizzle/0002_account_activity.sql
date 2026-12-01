CREATE TABLE account_activity (
  user_id TEXT NOT NULL,
  collection TEXT NOT NULL CHECK (collection IN ('solves', 'shape-attempts', 'cube-art', 'recall-attempts')),
  item_id TEXT NOT NULL,
  item_json TEXT NOT NULL CHECK (json_valid(item_json)),
  created_at INTEGER NOT NULL,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  PRIMARY KEY (user_id, collection, item_id)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX account_activity_recent ON account_activity (user_id, collection, created_at DESC, item_id DESC);
