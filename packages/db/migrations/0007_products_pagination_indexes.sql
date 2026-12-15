-- Partial indexes for server-side paginated Products Catalog queries (12k+ product workspaces).
CREATE INDEX IF NOT EXISTS crh_records_products_ws_updated
  ON crh_records (workspace_id, updated_at DESC, id)
  WHERE kind = 'products';

CREATE INDEX IF NOT EXISTS crh_records_products_ws_store
  ON crh_records (workspace_id, (payload->>'storeId'))
  WHERE kind = 'products';

CREATE INDEX IF NOT EXISTS crh_records_products_ws_market
  ON crh_records (workspace_id, (payload->>'market'))
  WHERE kind = 'products';

CREATE INDEX IF NOT EXISTS crh_records_products_ws_state
  ON crh_records (workspace_id, (payload->>'workflowState'))
  WHERE kind = 'products';
