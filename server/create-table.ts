import { db } from "./src/db/index.js";
import { sql } from "drizzle-orm";

async function run() {
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS blocked_ips (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "ipAddress" varchar(45) NOT NULL UNIQUE,
        "reason" text,
        "blockedBy" text DEFAULT 'system',
        "expiresAt" timestamp,
        "createdAt" timestamp NOT NULL DEFAULT NOW()
      );
    `);
    console.log("Table blocked_ips created successfully");
  } catch (error) {
    console.error("Error creating table:", error);
  }
  process.exit(0);
}

run();
