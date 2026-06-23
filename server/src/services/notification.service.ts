import { env } from "../config/env";
import { logger } from "../utils/logger";
import { db } from "../db";
import { networkConfig } from "../db/schema";
import { eq } from "drizzle-orm";

export class NotificationService {
  private telegramBotToken: string | null = null;
  private telegramChatId: string | null = null;
  private configLoaded = false;

  constructor() {
    this.loadConfig();
  }

  private async loadConfig() {
    try {
      this.telegramBotToken = env.TELEGRAM_BOT_TOKEN?.trim() || null;
      this.telegramChatId = env.TELEGRAM_CHAT_ID?.toString().trim() || null;

      // Try to override with DB config if exists
      const configRecord = await db.select().from(networkConfig).where(eq(networkConfig.key, "notifications")).limit(1);
      
      if (configRecord.length > 0) {
        const dbConfig = configRecord[0].value as any;
        if (dbConfig.telegramBotToken) this.telegramBotToken = dbConfig.telegramBotToken.trim();
        if (dbConfig.telegramChatId) this.telegramChatId = dbConfig.telegramChatId.toString().trim();
      }

      if (this.telegramBotToken && this.telegramChatId) {
        logger.info("📱 Telegram Bot configured");
      } else {
        logger.warn("⚠️ Telegram Bot not fully configured");
      }

      this.configLoaded = true;
    } catch (error) {
      logger.error("Failed to load notification config:", error);
    }
  }

  public async sendBatchedAlerts(alerts: any[], metadata: { kabupaten?: string, instansi?: string }) {
    if (!alerts || alerts.length === 0) return;
    if (!this.configLoaded) await this.loadConfig();

    if (!this.telegramBotToken || !this.telegramChatId) {
      logger.warn("Telegram bot token or chat ID is missing. Cannot send notification.");
      return;
    }

    // Group alerts by type
    const batchedAlerts: { [type: string]: any[] } = {};
    for (const alert of alerts) {
      if (!batchedAlerts[alert.type]) {
        batchedAlerts[alert.type] = [];
      }
      batchedAlerts[alert.type].push(alert);
    }

    // Send one message per attack type
    for (const [type, typeAlerts] of Object.entries(batchedAlerts)) {
      const severity = typeAlerts[0]?.severity || "UNKNOWN";
      const totalIncidents = typeAlerts.length;
      
      // Get unique source IPs
      const uniqueSourceIps = Array.from(new Set(typeAlerts.map(a => a.sourceIp)));
      const sourceIpsText = uniqueSourceIps.length > 5 
        ? `${uniqueSourceIps.slice(0, 5).join(", ")} (dan ${uniqueSourceIps.length - 5} lainnya)`
        : uniqueSourceIps.join(", ");
        
      // Get unique dest IPs
      const uniqueDestIps = Array.from(new Set(typeAlerts.map(a => a.destIp)));
      const destIpsText = uniqueDestIps.length > 5 
        ? `${uniqueDestIps.slice(0, 5).join(", ")} (dan ${uniqueDestIps.length - 5} lainnya)`
        : uniqueDestIps.join(", ");

      const locationText = [metadata.instansi, metadata.kabupaten].filter(Boolean).join(", ") || "Tidak diketahui";

      // Build message
      let message = `🚨 *PEMBERITAHUAN SERANGAN* 🚨\n\n`;
      message += `*Jenis Serangan*: ${type}\n`;
      message += `*Tingkat Keparahan*: ${severity.toUpperCase()}\n`;
      message += `*Jumlah Insiden*: ${totalIncidents}\n`;
      message += `*Lokasi / Instansi*: ${locationText}\n`;
      message += `*Sumber IP*: ${sourceIpsText}\n`;
      message += `*Target IP*: ${destIpsText}\n\n`;
      message += `*Deskripsi Masalah*:\nTerdeteksi aktivitas ${type} yang dikategorikan sebagai ${severity}. `;
      message += `Aktivitas ini berasal dari ${uniqueSourceIps.length} alamat IP unik dan menargetkan ${uniqueDestIps.length} alamat IP pada jaringan. `;
      message += `Mohon segera melakukan pengecekan dan mitigasi.`;

      // Send via Telegram
      const url = `https://api.telegram.org/bot${this.telegramBotToken}/sendMessage`;
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            chat_id: this.telegramChatId,
            text: message,
            parse_mode: "Markdown"
          })
        });

        if (!response.ok) {
          const errData = await response.text();
          logger.error(`Failed to send Telegram notification for ${type}: ${errData}`);
        } else {
          logger.info(`Telegram notification sent for ${type} (batch of ${totalIncidents})`);
        }
      } catch (error) {
        logger.error(`Error sending Telegram notification for ${type}:`, error);
      }
    }
  }
}

export const notificationService = new NotificationService();
