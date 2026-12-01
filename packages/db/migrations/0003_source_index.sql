ALTER TABLE crh_records ADD COLUMN source_url_hash text;
UPDATE crh_records SET source_url_hash=encode(sha256(convert_to(payload->>'url','UTF8')),'hex') WHERE kind='products';
DROP INDEX crh_product_source;
CREATE UNIQUE INDEX crh_product_source ON crh_records(workspace_id,source_url_hash,(payload->>'market'),(payload->>'currency')) WHERE kind='products';
