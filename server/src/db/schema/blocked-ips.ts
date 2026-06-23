import { pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";

export const blockedIps = pgTable("blocked_ips", {
  id: uuid("id").primaryKey().defaultRandom(),
  ipAddress: varchar("ipAddress", { length: 45 }).notNull().unique(),
  reason: text("reason"),
  blockedBy: text("blockedBy").default("system"),
  expiresAt: timestamp("expiresAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull()
});
