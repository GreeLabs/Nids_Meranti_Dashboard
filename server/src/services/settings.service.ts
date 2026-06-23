import { db } from "../db";
import { networkConfig } from "../db/schema";
import { eq } from "drizzle-orm";

export class SettingsService {
  public async getConfig(key: string) {
    const result = await db.select().from(networkConfig).where(eq(networkConfig.key, key)).limit(1);
    return result.length > 0 ? result[0].value : {};
  }

  public async updateConfig(key: string, value: any, userId?: string) {
    const existing = await db.select().from(networkConfig).where(eq(networkConfig.key, key)).limit(1);
    if (existing.length > 0) {
      return await db.update(networkConfig)
        .set({ value, updatedBy: userId, updatedAt: new Date() })
        .where(eq(networkConfig.key, key))
        .returning();
    } else {
      return await db.insert(networkConfig)
        .values({ key, value, updatedBy: userId })
        .returning();
    }
  }
}

export const settingsService = new SettingsService();
