import { pgTable, text, timestamp, uuid, jsonb, integer, pgEnum, boolean, real } from "drizzle-orm/pg-core";

export const packetStatusEnum = pgEnum("packet_status", ["allowed", "blocked", "flagged"]);

export const packets = pgTable("packets", {
  id: uuid("id").primaryKey(), // Using Python-generated UUIDs
  timestamp: timestamp("timestamp").defaultNow().notNull(),
  protocol: text("protocol").notNull(),
  sourceIp: text("sourceIp").notNull(),
  sourcePort: integer("sourcePort"),
  destIp: text("destIp").notNull(),
  destPort: integer("destPort"),
  size: integer("size").notNull(),
  flags: text("flags"),
  status: packetStatusEnum("status").default("allowed").notNull(),
  isAnomaly: boolean("isAnomaly").default(false).notNull(),
  features: jsonb("features"),
  prediction: text("prediction"),
  predictionScore: real("predictionScore")
});
