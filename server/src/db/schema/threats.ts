import { pgTable, text, timestamp, uuid, integer, pgEnum, real } from "drizzle-orm/pg-core";
import { severityEnum } from "./alerts";

export const threatStatusEnum = pgEnum("threat_status", ["active", "monitoring", "blocked"]);

export const threatSources = pgTable("threat_sources", {
  id: uuid("id").primaryKey(), // Using Python-generated UUIDs
  ipAddress: text("ipAddress").notNull(),
  kabupaten: text("kabupaten").notNull(),
  perangkat: text("perangkat").notNull(),
  instansi: text("instansi"),
  latitude: real("latitude").default(0),
  longitude: real("longitude").default(0),
  attackType: text("attackType").notNull(),
  severity: severityEnum("severity").notNull(),
  attackCount: integer("attackCount").default(1).notNull(),
  status: threatStatusEnum("status").default("active").notNull(),
  lastSeenAt: timestamp("lastSeenAt").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull()
});
