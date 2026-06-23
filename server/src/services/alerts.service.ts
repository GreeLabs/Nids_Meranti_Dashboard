import { db } from "../db";
import { alerts, alertStatusEnum } from "../db/schema/alerts";
import { alertRules } from "../db/schema/alert-rules";
import { eq, desc } from "drizzle-orm";

export class AlertsService {
  static async getAlerts(limit: number = 50, offset: number = 0) {
    return db.select()
      .from(alerts)
      .orderBy(desc(alerts.createdAt))
      .limit(limit)
      .offset(offset);
  }

  static async getAlertById(id: string) {
    const [alert] = await db.select().from(alerts).where(eq(alerts.id, id));
    return alert;
  }

  static async updateAlertStatus(id: string, status: typeof alertStatusEnum.enumValues[number], userId?: string) {
    const updateData: any = { status };
    if (status === "acknowledged" && userId) {
      updateData.acknowledgedBy = userId;
      updateData.acknowledgedAt = new Date();
    } else if (status === "resolved") {
      updateData.resolvedAt = new Date();
    }
    
    const [updatedAlert] = await db.update(alerts)
      .set(updateData)
      .where(eq(alerts.id, id))
      .returning();
      
    return updatedAlert;
  }

  static async getAlertRules() {
    return db.select().from(alertRules).orderBy(desc(alertRules.createdAt)).limit(100);
  }

  static async createAlertRule(data: any) {
    const [newRule] = await db.insert(alertRules)
      .values(data)
      .returning();
    return newRule;
  }
}
