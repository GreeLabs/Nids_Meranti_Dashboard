import { db } from "../db/index.js";
import { threatSources } from "../db/schema/index.js";
import { eq, desc, sql, sum, count } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";

export class ThreatsService {
  public async getThreatSources(limit: number = 100, offset: number = 0) {
    return await db.select().from(threatSources).orderBy(desc(threatSources.lastSeenAt)).limit(limit).offset(offset);
  }

  public async getGeoStats() {
    // Use SQL aggregation instead of loading all rows into memory
    const [topLocationsQuery, recentThreatsQuery, totalQuery, mapPointsQuery] = await Promise.all([
      // Top locations by attack count — SQL GROUP BY + SUM
      db.select({
        name: sql`COALESCE(${threatSources.instansi}, 'Unknown')`.as('name'),
        count: sum(threatSources.attackCount).mapWith(Number),
      })
      .from(threatSources)
      .groupBy(sql`COALESCE(${threatSources.instansi}, 'Unknown')`)
      .orderBy(sql`sum(${threatSources.attackCount}) DESC`)
      .limit(5),

      // Recent threats — only 5 most recent
      db.select().from(threatSources).orderBy(desc(threatSources.lastSeenAt)).limit(5),

      // Total attack count — SQL SUM
      db.select({
        total: sum(threatSources.attackCount).mapWith(Number),
      }).from(threatSources),

      // Map points - fetch all active or high threat sources with coordinates
      db.select({
        ip: threatSources.ipAddress,
        latitude: threatSources.latitude,
        longitude: threatSources.longitude,
        attackCount: threatSources.attackCount,
        kabupaten: threatSources.kabupaten,
        instansi: threatSources.instansi
      }).from(threatSources)
      .where(sql`${threatSources.latitude} != 0 AND ${threatSources.longitude} != 0`)
      .orderBy(desc(threatSources.lastSeenAt))
      .limit(100),
    ]);

    return {
      topLocations: topLocationsQuery.map(r => ({
        name: r.name || 'Unknown',
        count: r.count || 0
      })),
      recentThreats: recentThreatsQuery,
      totalThreats: totalQuery[0]?.total || 0,
      mapPoints: mapPointsQuery
    };
  }

  public async getThreatSourceById(id: string) {
    const [threatSource] = await db.select().from(threatSources).where(eq(threatSources.id, id));
    return threatSource;
  }

  public async createThreatSource(data: typeof threatSources.$inferInsert) {
    const [threatSource] = await db.insert(threatSources).values({
      ...data,
      id: data.id || uuidv4()
    }).returning();
    return threatSource;
  }

  public async updateThreatSource(id: string, data: Partial<typeof threatSources.$inferInsert>) {
    const [threatSource] = await db.update(threatSources)
      .set({ ...data, lastSeenAt: new Date() })
      .where(eq(threatSources.id, id))
      .returning();
    return threatSource;
  }

  public async deleteThreatSource(id: string) {
    await db.delete(threatSources).where(eq(threatSources.id, id));
    return true;
  }
}

export const threatsService = new ThreatsService();
