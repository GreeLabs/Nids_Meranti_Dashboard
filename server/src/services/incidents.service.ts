import { db } from "../db/index.js";
import { incidents, incidentTimeline } from "../db/schema/index.js";
import { eq, desc } from "drizzle-orm";

export class IncidentsService {
  public async getIncidents(limit: number = 100, offset: number = 0) {
    return await db.select().from(incidents).orderBy(desc(incidents.createdAt)).limit(limit).offset(offset);
  }

  public async getIncidentById(id: string) {
    const [incident] = await db.select().from(incidents).where(eq(incidents.id, id));
    return incident;
  }

  public async createIncident(data: typeof incidents.$inferInsert) {
    const [incident] = await db.insert(incidents).values(data).returning();
    return incident;
  }

  public async updateIncident(id: string, data: Partial<typeof incidents.$inferInsert>) {
    const [incident] = await db.update(incidents)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(incidents.id, id))
      .returning();
    return incident;
  }

  public async deleteIncident(id: string) {
    await db.delete(incidents).where(eq(incidents.id, id));
    return true;
  }

  public async getIncidentTimeline(incidentId: string) {
    return await db.select().from(incidentTimeline)
      .where(eq(incidentTimeline.incidentId, incidentId))
      .orderBy(desc(incidentTimeline.createdAt));
  }

  public async addTimelineEntry(data: typeof incidentTimeline.$inferInsert) {
    const [entry] = await db.insert(incidentTimeline).values(data).returning();
    return entry;
  }
}

export const incidentsService = new IncidentsService();
