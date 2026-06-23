import { pgTable, text, timestamp, uuid, integer, pgEnum } from "drizzle-orm/pg-core";
import { user } from "./auth";

export const reportTypeEnum = pgEnum("report_type", ["security_summary", "threat_analysis", "compliance", "incident", "custom"]);
export const reportFormatEnum = pgEnum("report_format", ["pdf", "csv"]);
export const reportStatusEnum = pgEnum("report_status", ["pending", "generating", "completed", "failed"]);

export const reports = pgTable("reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  type: reportTypeEnum("type").notNull(),
  format: reportFormatEnum("format").default("pdf").notNull(),
  description: text("description"),
  dateRangeStart: timestamp("dateRangeStart").notNull(),
  dateRangeEnd: timestamp("dateRangeEnd").notNull(),
  status: reportStatusEnum("status").default("pending").notNull(),
  filePath: text("filePath"),
  fileSize: integer("fileSize"),
  generatedBy: text("generatedBy").notNull().references(() => user.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  completedAt: timestamp("completedAt")
});
