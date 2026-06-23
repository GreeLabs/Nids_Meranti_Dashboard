import { pgTable, text, timestamp, uuid, jsonb, integer, pgEnum, real } from "drizzle-orm/pg-core";
import { user } from "./auth";

export const severityEnum = pgEnum("severity", ["critical", "high", "medium", "low"]);
export const alertStatusEnum = pgEnum("alert_status", ["new", "acknowledged", "investigating", "resolved", "dismissed"]);

export const alerts = pgTable("alerts", {
  id: uuid("id").primaryKey(), // Using Python-generated UUIDs
  type: text("type").notNull(),
  severity: severityEnum("severity").notNull(),
  sourceIp: text("sourceIp").notNull(),
  sourcePort: integer("sourcePort"),
  destIp: text("destIp").notNull(),
  destPort: integer("destPort"),
  protocol: text("protocol"),
  ruleTriggered: text("ruleTriggered"),
  description: text("description"),
  aiConfidence: real("aiConfidence"),
  status: alertStatusEnum("status").default("new").notNull(),
  acknowledgedBy: text("acknowledgedBy").references(() => user.id),
  acknowledgedAt: timestamp("acknowledgedAt"),
  resolvedAt: timestamp("resolvedAt"),
  rawData: jsonb("rawData"),
  createdAt: timestamp("createdAt").defaultNow().notNull()
});
