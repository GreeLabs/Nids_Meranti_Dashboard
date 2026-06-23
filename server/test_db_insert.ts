import "dotenv/config";
import fs from "fs/promises";
import { db } from "./src/db";
import { packets, alerts, threatSources } from "./src/db/schema";
import { sql } from "drizzle-orm";

async function test() {
  try {
    const jsonPath = "E:\\LastP\\server\\generated-reports\\nids_output_5be80800-642b-4fce-8be9-4090b823e5b9.json";
    const fileContent = await fs.readFile(jsonPath, "utf-8");
    const jsonData = JSON.parse(fileContent);

    console.log("JSON parsed successfully. Testing alerts insert...");

    if (jsonData.alerts && jsonData.alerts.length > 0) {
      const mappedAlerts = jsonData.alerts.map((a: any) => ({
        ...a,
        createdAt: a.createdAt ? new Date(a.createdAt) : new Date(),
        acknowledgedAt: a.acknowledgedAt ? new Date(a.acknowledgedAt) : null,
        resolvedAt: a.resolvedAt ? new Date(a.resolvedAt) : null,
      }));
      
      console.log("Alerts to insert:", mappedAlerts.length);
      try {
        await db.insert(alerts).values(mappedAlerts).onConflictDoNothing();
        console.log("Alerts insert OK");
      } catch (e) {
        console.error("ALERTS INSERT ERROR:", e);
      }
    }

    if (jsonData.threat_sources && jsonData.threat_sources.length > 0) {
      const enrichedThreats = jsonData.threat_sources.map((ts: any) => ({
        ...ts,
        kabupaten: "Test",
        perangkat: "Test",
        instansi: "Test",
        latitude: 0,
        longitude: 0,
        lastSeenAt: ts.lastSeenAt ? new Date(ts.lastSeenAt) : new Date(),
        createdAt: ts.createdAt ? new Date(ts.createdAt) : new Date()
      }));

      console.log("Threats to insert:", enrichedThreats.length);
      try {
        await db.insert(threatSources).values(enrichedThreats).onConflictDoNothing();
        console.log("Threats insert OK");
      } catch (e) {
        console.error("THREATS INSERT ERROR:", e);
      }
    }

  } catch (err) {
    console.error("MAIN ERROR:", err);
  }
}

test();
