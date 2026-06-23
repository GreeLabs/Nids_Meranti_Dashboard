import { db } from "../db";
import { packets } from "../db/schema";
import { desc, count, eq, gte } from "drizzle-orm";

export class MonitorService {
  public async getRecentPackets(limit: number = 50) {
    return await db.select().from(packets).orderBy(desc(packets.timestamp)).limit(limit);
  }

  public async getNetworkStats() {
    // Real DB queries in parallel
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
    
    const [totalResult, anomalyResult, recentResult] = await Promise.all([
      db.select({ value: count() }).from(packets),
      db.select({ value: count() }).from(packets).where(eq(packets.isAnomaly, true)),
      db.select({ value: count() }).from(packets).where(gte(packets.timestamp, fiveMinAgo)),
    ]);

    return {
      totalPackets: totalResult[0].value,
      anomalyPackets: anomalyResult[0].value,
      recentPackets5min: recentResult[0].value,
    };
  }

  // Called to broadcast new packets via WebSocket (lazy import to avoid circular dep)
  public broadcastPacket(packet: any) {
    import("../index").then(({ io }) => {
      io.emit("new_packet", packet);
    }).catch(() => {});
  }
}

export const monitorService = new MonitorService();
