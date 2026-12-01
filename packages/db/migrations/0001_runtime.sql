CREATE TABLE crh_records (
  kind text NOT NULL,
  id text NOT NULL,
  workspace_id text,
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(kind,id),
  CHECK (kind IN ('workspaces','stores','products','ads','experiments','jobs','scorecards','costScenarios','auditEvents')),
  CHECK (payload->>'isDemo' IS DISTINCT FROM 'true' AND payload->>'dataMode' IS DISTINCT FROM 'demo')
);
CREATE INDEX crh_records_workspace_kind ON crh_records(workspace_id,kind);
CREATE INDEX crh_records_job_state ON crh_records((payload->>'state')) WHERE kind='jobs';
CREATE UNIQUE INDEX crh_product_source ON crh_records(workspace_id,(payload->>'url'),(payload->>'market'),(payload->>'currency')) WHERE kind='products';
CREATE TABLE crh_runtime (key text PRIMARY KEY, value jsonb NOT NULL);
CREATE TABLE crh_users (
  id uuid PRIMARY KEY, email text NOT NULL UNIQUE, name text NOT NULL,
  password_hash text NOT NULL, role text NOT NULL DEFAULT 'researcher' CHECK(role IN ('admin','researcher','viewer')),
  disabled boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE crh_members (
  workspace_id text NOT NULL, user_id uuid NOT NULL REFERENCES crh_users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK(role IN ('admin','researcher','viewer')), PRIMARY KEY(workspace_id,user_id)
);
CREATE TABLE crh_sessions (
  token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES crh_users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK(kind IN ('browser','extension')), expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crh_session_expiry ON crh_sessions(expires_at);
CREATE TABLE crh_login_attempts (key text PRIMARY KEY, attempts integer NOT NULL, window_start timestamptz NOT NULL);
CREATE TABLE crh_connections (
  workspace_id text NOT NULL, source text NOT NULL, account text NOT NULL,
  encrypted_token text NOT NULL, scopes text NOT NULL, last_success_at timestamptz, error_code text,
  PRIMARY KEY(workspace_id,source)
);
CREATE TABLE crh_oauth_states (
  state_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES crh_users(id), workspace_id text NOT NULL,
  shop text NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE crh_webhooks (
  source text NOT NULL, delivery_id text NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(source,delivery_id)
);
