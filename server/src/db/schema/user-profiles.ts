import { pgTable, text, timestamp, uuid, jsonb, pgEnum } from "drizzle-orm/pg-core";
import { user } from "./auth";

export const roleEnum = pgEnum("role", ["admin", "analyst", "viewer"]);
export const userStatusEnum = pgEnum("user_status", ["active", "inactive", "locked"]);

export const userProfiles = pgTable("user_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("userId").notNull().unique().references(() => user.id, { onDelete: "cascade" }),
  role: roleEnum("role").default("viewer").notNull(),
  department: text("department"),
  phone: text("phone"),
  lastLogin: timestamp("lastLogin"),
  status: userStatusEnum("status").default("active").notNull(),
  preferences: jsonb("preferences").default({}),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull()
});
