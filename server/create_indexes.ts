import "dotenv/config";
import postgres from "postgres";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL not set");
  process.exit(1);
}

const sql = postgres(DATABASE_URL, { prepare: false });

async function createIndexes() {
  console.log("🔧 Creating performance indexes...\n");

  const indexes = [
    // PACKETS (tabel terbesar)
    `CREATE INDEX IF NOT EXISTS idx_packets_timestamp ON packets ("timestamp" DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_packets_status ON packets ("status")`,
    `CREATE INDEX IF NOT EXISTS idx_packets_is_anomaly ON packets ("isAnomaly")`,
    
    // ALERTS
    `CREATE INDEX IF NOT EXISTS idx_alerts_created_at ON alerts ("createdAt" DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_alerts_severity ON alerts ("severity")`,
    `CREATE INDEX IF NOT EXISTS idx_alerts_status ON alerts ("status")`,
    `CREATE INDEX IF NOT EXISTS idx_alerts_source_ip ON alerts ("sourceIp")`,
    
    // THREAT SOURCES
    `CREATE INDEX IF NOT EXISTS idx_threat_sources_status ON threat_sources ("status")`,
    `CREATE INDEX IF NOT EXISTS idx_threat_sources_last_seen ON threat_sources ("lastSeenAt" DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_threat_sources_kabupaten ON threat_sources ("kabupaten")`,
    `CREATE INDEX IF NOT EXISTS idx_threat_sources_severity ON threat_sources ("severity")`,
    
    // INCIDENTS
    `CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents ("status")`,
    `CREATE INDEX IF NOT EXISTS idx_incidents_created_at ON incidents ("createdAt" DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_incidents_severity ON incidents ("severity")`,
    
    // INCIDENT TIMELINE (FK tidak auto-index!)
    `CREATE INDEX IF NOT EXISTS idx_incident_timeline_incident_id ON incident_timeline ("incidentId")`,
    `CREATE INDEX IF NOT EXISTS idx_incident_timeline_created_at ON incident_timeline ("createdAt" DESC)`,
    
    // REPORTS
    `CREATE INDEX IF NOT EXISTS idx_reports_created_at ON reports ("createdAt" DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_reports_status ON reports ("status")`,
    
    // ALERT RULES
    `CREATE INDEX IF NOT EXISTS idx_alert_rules_created_at ON alert_rules ("createdAt" DESC)`,
  ];

  let success = 0;
  let failed = 0;

  for (const idx of indexes) {
    try {
      await sql.unsafe(idx);
      const name = idx.match(/IF NOT EXISTS (\S+)/)?.[1] || "unknown";
      console.log(`  ✅ ${name}`);
      success++;
    } catch (err: any) {
      const name = idx.match(/IF NOT EXISTS (\S+)/)?.[1] || "unknown";
      console.log(`  ❌ ${name}: ${err.message}`);
      failed++;
    }
  }

  console.log(`\n📊 Done: ${success} created, ${failed} failed`);
  
  // Verify
  const result = await sql`
    SELECT tablename, indexname 
    FROM pg_indexes 
    WHERE schemaname = 'public' 
    AND indexname LIKE 'idx_%'
    ORDER BY tablename, indexname
  `;
  
  console.log(`\n📋 All custom indexes in database:`);
  for (const row of result) {
    console.log(`  ${row.tablename} → ${row.indexname}`);
  }

  await sql.end();
}

createIndexes().catch(err => {
  console.error("Fatal error:", err);
  process.exit(1);
});
