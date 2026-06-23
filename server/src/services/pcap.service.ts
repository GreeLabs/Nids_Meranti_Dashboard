import { spawn } from "child_process";
import fs from "fs/promises";
import path from "path";
import { v4 as uuidv4 } from "uuid";
import { db } from "../db";
import { packets, alerts, threatSources } from "../db/schema";
import { notificationService } from "./notification.service";
import { logger } from "../utils/logger";
import { env } from "../config/env";
import { eq, sql } from "drizzle-orm";
import { io } from "../index";

export interface PcapMetadata {
  kabupaten: string;
  perangkat: string;
  instansi: string;
  latitude: number;
  longitude: number;
  threshold?: number;
}

export class PcapService {
  public async processPcapFile(pcapFilePath: string, metadata: PcapMetadata): Promise<any> {
    const jobId = uuidv4();
    const outputJsonPath = path.join(env.REPORT_OUTPUT_DIR, `nids_output_${jobId}.json`);
    
    // Ensure output dir exists
    await fs.mkdir(env.REPORT_OUTPUT_DIR, { recursive: true });

    logger.info(`Started PCAP processing job ${jobId} for file ${pcapFilePath}`);

    return new Promise((resolve, reject) => {
      // Resolve paths to absolute paths so Python finds them correctly regardless of cwd
      const absPcapPath = path.resolve(pcapFilePath);
      const absModelPath = path.resolve(env.XGBOOST_MODEL_PATH);
      const absOutputPath = path.resolve(outputJsonPath);

      // Build python arguments
      const args = [
        "nids_export.py",
        "--pcap", absPcapPath,
        "--bundle", absModelPath,
        "--output", absOutputPath,
        "--threshold", (metadata.threshold || 0.5).toString()
      ];

      // Add UNSW if configured
      if (env.UNSW_CSV_PATH) {
        args.push("--unsw", path.resolve(env.UNSW_CSV_PATH));
      }

      logger.debug(`Running python command: ${env.PYTHON_PATH} ${args.join(" ")}`);

      // We run the command from the root of the project (e:\LastP) where nids_export.py lives.
      // So cwd is the parent of 'server' dir
      const pythonProcess = spawn(env.PYTHON_PATH, args, {
        cwd: path.resolve(process.cwd(), ".."),
        env: { ...process.env, PYTHONIOENCODING: "utf8" }
      });

      let stdout = "";
      let stderr = "";

      pythonProcess.stdout.on("data", (data) => {
        stdout += data.toString();
      });

      pythonProcess.on("error", (err) => {
        logger.error(`Python spawn error: ${err.message}`);
        reject(new Error(`Failed to start Python: ${err.message}`));
      });

      pythonProcess.stderr.on("data", (data) => {
        stderr += data.toString();
        logger.warn(`Python stderr: ${data.toString()}`);
      });

      pythonProcess.on("close", async (code) => {
        logger.info(`Python process exited with code ${code}`);
        
        if (code !== 0) {
          logger.error(`Python script failed. Output: ${stderr}`);
          return reject(new Error(`Python script failed with code ${code}`));
        }

        try {
          // Read the output JSON
          const fileContent = await fs.readFile(outputJsonPath, "utf-8");
          const jsonData = JSON.parse(fileContent);

          logger.info(`Successfully parsed JSON output for job ${jobId}`);

          // Execute database inserts in a transaction
          await db.transaction(async (tx) => {
            
            // 1. Insert Packets
            if (jsonData.packets && jsonData.packets.length > 0) {
              const mappedPackets = jsonData.packets.map((p: any) => ({
                ...p,
                timestamp: p.timestamp ? new Date(p.timestamp) : new Date()
              }));
              const batchSize = 1000;
              for (let i = 0; i < mappedPackets.length; i += batchSize) {
                const batch = mappedPackets.slice(i, i + batchSize);
                await tx.insert(packets).values(batch).onConflictDoNothing();
              }
              logger.info(`Inserted ${mappedPackets.length} packets`);
              
              // Broadcast sample packets
              io.emit('new-packet', mappedPackets.slice(0, 10)); // just broadcast top 10 to not flood
            }

            // 2. Insert Alerts
            if (jsonData.alerts && jsonData.alerts.length > 0) {
              const mappedAlerts = jsonData.alerts.map((a: any) => ({
                ...a,
                createdAt: a.createdAt ? new Date(a.createdAt) : new Date(),
                acknowledgedAt: a.acknowledgedAt ? new Date(a.acknowledgedAt) : null,
                resolvedAt: a.resolvedAt ? new Date(a.resolvedAt) : null,
              }));

              const batchSize = 1000;
              for (let i = 0; i < mappedAlerts.length; i += batchSize) {
                const batch = mappedAlerts.slice(i, i + batchSize);
                await tx.insert(alerts).values(batch).onConflictDoNothing();
              }
              logger.info(`Inserted ${mappedAlerts.length} alerts`);

              // Notify for critical/high alerts (Batched via Telegram)
              const highCriticalAlerts = mappedAlerts.filter(
                (a: any) => a.severity === "critical" || a.severity === "high"
              );
              
              if (highCriticalAlerts.length > 0) {
                notificationService.sendBatchedAlerts(highCriticalAlerts, {
                  kabupaten: metadata.kabupaten,
                  instansi: metadata.instansi
                }).catch(err => 
                  logger.error(`Failed to send batched notifications: ${err}`)
                );
              }
              
              // Broadcast alerts
              io.emit('new-alert', mappedAlerts);
            }

            // 3. Enrich and Insert Threat Sources
            if (jsonData.threat_sources && jsonData.threat_sources.length > 0) {
              const enrichedThreats = jsonData.threat_sources.map((ts: any) => ({
                ...ts,
                kabupaten: metadata.kabupaten,
                perangkat: metadata.perangkat,
                instansi: metadata.instansi || null,
                latitude: metadata.latitude || 0,
                longitude: metadata.longitude || 0,
                lastSeenAt: ts.lastSeenAt ? new Date(ts.lastSeenAt) : new Date(),
                createdAt: ts.createdAt ? new Date(ts.createdAt) : new Date()
              }));

              const batchSize = 1000;
              for (let i = 0; i < enrichedThreats.length; i += batchSize) {
                const batch = enrichedThreats.slice(i, i + batchSize);
                await tx.insert(threatSources).values(batch).onConflictDoNothing();
              }
              logger.info(`Inserted ${enrichedThreats.length} threat sources`);
            }
          });

          // Cleanup PCAP and JSON files (optional, we might want to keep PCAP)
          // await fs.unlink(pcapFilePath).catch(() => {});
          await fs.unlink(outputJsonPath).catch(() => {});

          resolve(jsonData.meta.summary);
          
        } catch (error) {
          logger.error(`Failed to process database inserts for job ${jobId}:`, error);
          reject(error);
        }
      });
    });
  }
}

export const pcapService = new PcapService();
