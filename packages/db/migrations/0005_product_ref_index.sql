-- Child records (scorecards, cost scenarios, ads) are looked up by payload->>'productId' (see postgresStore.selectRecords).
CREATE INDEX IF NOT EXISTS crh_records_product_ref ON crh_records(kind,(payload->>'productId')) WHERE payload->>'productId' IS NOT NULL;
