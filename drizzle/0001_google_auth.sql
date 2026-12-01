CREATE TABLE google_oauth_flows (
  state_hash TEXT PRIMARY KEY,
  browser_hash TEXT NOT NULL,
  verifier TEXT NOT NULL,
  nonce TEXT NOT NULL,
  return_to TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX google_oauth_flows_expiry ON google_oauth_flows (expires_at);
--> statement-breakpoint
CREATE TABLE google_sessions (
  session_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  email_hash TEXT NOT NULL,
  email_domain TEXT NOT NULL,
  workspace_domain TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX google_sessions_expiry ON google_sessions (expires_at);
