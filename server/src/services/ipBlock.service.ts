import { db } from "../db/index.js";
import { blockedIps } from "../db/schema/index.js";
import { eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";

export class IpBlockService {
  public async getBlockedIps() {
    return await db.select().from(blockedIps).orderBy(blockedIps.createdAt);
  }

  public async blockIp(ipAddress: string, reason?: string, blockedBy: string = "system", expiresAt?: Date) {
    const existing = await this.isBlocked(ipAddress);
    if (existing) {
      throw new Error(`IP ${ipAddress} is already blocked.`);
    }

    const [blocked] = await db.insert(blockedIps).values({
      id: uuidv4(),
      ipAddress,
      reason,
      blockedBy,
      expiresAt
    }).returning();
    
    // In a real system, we might also call a firewall API here (e.g. iptables, pfSense, AWS WAF)
    // For this project, we only maintain the database record.

    return blocked;
  }

  public async unblockIp(ipAddress: string) {
    const existing = await this.isBlocked(ipAddress);
    if (!existing) {
      throw new Error(`IP ${ipAddress} is not currently blocked.`);
    }

    await db.delete(blockedIps).where(eq(blockedIps.ipAddress, ipAddress));
    
    // Call firewall API to unblock here

    return true;
  }

  public async isBlocked(ipAddress: string): Promise<boolean> {
    const [record] = await db.select().from(blockedIps).where(eq(blockedIps.ipAddress, ipAddress));
    if (!record) return false;
    
    // Check if expired
    if (record.expiresAt && new Date(record.expiresAt) < new Date()) {
      await this.unblockIp(ipAddress); // auto unblock
      return false;
    }
    
    return true;
  }
}

export const ipBlockService = new IpBlockService();
