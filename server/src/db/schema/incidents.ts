import { pgTable, text, timestamp, uuid, pgEnum } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { severityEnum } from "./alerts";

export const incidentStatusEnum = pgEnum("incident_status", ["open", "investigating", "contained", "resolved", "closed"]);

export const incidents = pgTable("incidents", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  description: text("description"),
  severity: severityEnum("severity").notNull(),
  status: incidentStatusEnum("status").default("open").notNull(),
  type: text("type"),
  sourceIp: text("sourceIp"),
  assigneeId: text("assigneeId").references(() => user.id),
  affectedSystems: text("affectedSystems").array().default([]),
  relatedAlertIds: uuid("relatedAlertIds").array().default([]),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  resolvedAt: timestamp("resolvedAt")
});

export const incidentTimeline = pgTable("incident_timeline", {
  id: uuid("id").primaryKey().defaultRandom(),
  incidentId: uuid("incidentId").notNull().references(() => incidents.id, { onDelete: "cascade" }),
  userId: text("userId").references(() => user.id),
  action: text("action").notNull(),
  details: text("details"),
  createdAt: timestamp("createdAt").defaultNow().notNull()
});
