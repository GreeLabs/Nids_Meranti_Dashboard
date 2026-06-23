import { pgTable, text, timestamp, uuid, jsonb } from "drizzle-orm/pg-core";
import { user } from "./auth";

export const networkConfig = pgTable("network_config", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: text("key").notNull().unique(), // e.g. "general", "security", "notifications", "firewall_rules"
  value: jsonb("value").notNull(),
  updatedBy: text("updatedBy").references(() => user.id),
  updatedAt: timestamp("updatedAt").defaultNow().notNull()
});
