-- ============================================================
-- NIDS Dashboard — Database Performance Indexes
-- Jalankan script ini di Supabase SQL Editor
-- ============================================================

-- ==== PACKETS (tabel terbesar, bisa 100k+ baris) ====
CREATE INDEX IF NOT EXISTS idx_packets_timestamp ON packets ("timestamp" DESC);
CREATE INDEX IF NOT EXISTS idx_packets_status ON packets ("status");
CREATE INDEX IF NOT EXISTS idx_packets_is_anomaly ON packets ("isAnomaly");

-- ==== ALERTS ====
CREATE INDEX IF NOT EXISTS idx_alerts_created_at ON alerts ("createdAt" DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_severity ON alerts ("severity");
CREATE INDEX IF NOT EXISTS idx_alerts_status ON alerts ("status");
CREATE INDEX IF NOT EXISTS idx_alerts_source_ip ON alerts ("sourceIp");

-- ==== THREAT SOURCES ====
CREATE INDEX IF NOT EXISTS idx_threat_sources_status ON threat_sources ("status");
CREATE INDEX IF NOT EXISTS idx_threat_sources_last_seen ON threat_sources ("lastSeenAt" DESC);
CREATE INDEX IF NOT EXISTS idx_threat_sources_kabupaten ON threat_sources ("kabupaten");
CREATE INDEX IF NOT EXISTS idx_threat_sources_severity ON threat_sources ("severity");

-- ==== INCIDENTS ====
CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents ("status");
CREATE INDEX IF NOT EXISTS idx_incidents_created_at ON incidents ("createdAt" DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_severity ON incidents ("severity");

-- ==== INCIDENT TIMELINE (FK tidak otomatis di-index di Postgres!) ====
CREATE INDEX IF NOT EXISTS idx_incident_timeline_incident_id ON incident_timeline ("incidentId");
CREATE INDEX IF NOT EXISTS idx_incident_timeline_created_at ON incident_timeline ("createdAt" DESC);

-- ==== REPORTS ====
CREATE INDEX IF NOT EXISTS idx_reports_created_at ON reports ("createdAt" DESC);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports ("status");

-- ==== ALERT RULES ====
CREATE INDEX IF NOT EXISTS idx_alert_rules_created_at ON alert_rules ("createdAt" DESC);

-- ============================================================
-- VERIFIKASI: Lihat semua index yang sudah dibuat
-- ============================================================
-- SELECT tablename, indexname FROM pg_indexes 
-- WHERE schemaname = 'public' ORDER BY tablename;
