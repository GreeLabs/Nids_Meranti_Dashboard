import { db } from "./src/db/index.js";
import { sql } from "drizzle-orm";

async function main() {
  try {
    await db.execute(sql`ALTER TABLE "user" ADD COLUMN IF NOT EXISTS role text;`);
    console.log("Role column added successfully.");
  } catch (error) {
    console.error("Error adding role column:", error);
  }
  process.exit(0);
}

main();
