-- Google Trends interest-over-time per keyword + geo, shared by all workspaces (workspace_id NULL).
ALTER TABLE crh_records DROP CONSTRAINT IF EXISTS crh_records_kind_check;
ALTER TABLE crh_records ADD CONSTRAINT crh_records_kind_check CHECK (
  kind IN ('workspaces','niches','stores','products','ads','experiments','jobs','scorecards','costScenarios','auditEvents','trendSeries')
);
