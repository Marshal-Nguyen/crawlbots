ALTER TABLE crh_connections ADD COLUMN sync_cursor text;
ALTER TABLE crh_connections ADD COLUMN sync_phase text NOT NULL DEFAULT 'products';
CREATE TABLE crh_company_orders (
 workspace_id text NOT NULL, source text NOT NULL, external_id text NOT NULL,
 created_at timestamptz NOT NULL, currency text NOT NULL, timezone text NOT NULL,
 gross numeric(20,4) NOT NULL, refunded numeric(20,4) NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace_id,source,external_id)
);
CREATE INDEX crh_company_orders_period ON crh_company_orders(workspace_id,created_at,currency);
