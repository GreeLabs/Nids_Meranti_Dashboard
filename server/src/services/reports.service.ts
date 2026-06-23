import { db } from "../db";
import { reports, alerts } from "../db/schema";
import { eq, desc, gte, lte, and, count } from "drizzle-orm";
import PDFDocument from "pdfkit";
import { Parser } from "@json2csv/plainjs";
import fs from "fs";
import fsPromises from "fs/promises";
import path from "path";
import { env } from "../config/env";
import { v4 as uuidv4 } from "uuid";

export class ReportsService {
  public async getReports(limit: number = 50, offset: number = 0) {
    return await db.select().from(reports).orderBy(desc(reports.createdAt)).limit(limit).offset(offset);
  }

  public async getReportById(id: string) {
    const results = await db.select().from(reports).where(eq(reports.id, id)).limit(1);
    return results.length > 0 ? results[0] : null;
  }

  public async generateReport(name: string, type: string, format: string, userId: string) {
    const id = uuidv4();
    const fileName = `${name.replace(/\s+/g, "_")}_${id}.${format}`;
    const filePath = path.join(env.REPORT_OUTPUT_DIR, fileName);

    // Ensure output directory exists
    const outputDir = path.dirname(filePath);
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    // Create DB entry (generating)
    const [report] = await db.insert(reports).values({
      id,
      name,
      type: type as any,
      format: format as any,
      dateRangeStart: thirtyDaysAgo,
      dateRangeEnd: now,
      status: "generating",
      generatedBy: userId,
    }).returning();

    // Async generation — query real data
    setTimeout(async () => {
      try {
        // Fetch real alerts from last 30 days (up to 500)
        const alertData = await db.select({
          id: alerts.id,
          type: alerts.type,
          severity: alerts.severity,
          sourceIp: alerts.sourceIp,
          sourcePort: alerts.sourcePort,
          destIp: alerts.destIp,
          destPort: alerts.destPort,
          protocol: alerts.protocol,
          status: alerts.status,
          aiConfidence: alerts.aiConfidence,
          description: alerts.description,
          createdAt: alerts.createdAt,
        })
        .from(alerts)
        .where(gte(alerts.createdAt, thirtyDaysAgo))
        .orderBy(desc(alerts.createdAt))
        .limit(500);

        // Count by severity
        const severityCounts = { critical: 0, high: 0, medium: 0, low: 0 };
        alertData.forEach(a => {
          if (a.severity in severityCounts) severityCounts[a.severity as keyof typeof severityCounts]++;
        });

        if (format === "pdf") {
          await new Promise<void>((resolve, reject) => {
            const doc = new PDFDocument({ margin: 50 });
            const stream = fs.createWriteStream(filePath);
            doc.pipe(stream);

            // Header
            doc.fontSize(22).font('Helvetica-Bold').text(`NIDS Report: ${name}`, { align: 'center' });
            doc.moveDown(0.5);
            doc.fontSize(10).font('Helvetica').fillColor('#666')
              .text(`Generated: ${now.toLocaleString()} | Type: ${type} | Period: Last 30 days`, { align: 'center' });
            doc.moveDown(1);

            // Summary
            doc.fontSize(14).font('Helvetica-Bold').fillColor('#000').text('Summary');
            doc.moveDown(0.3);
            doc.fontSize(10).font('Helvetica');
            doc.text(`Total Alerts: ${alertData.length}`);
            doc.text(`Critical: ${severityCounts.critical} | High: ${severityCounts.high} | Medium: ${severityCounts.medium} | Low: ${severityCounts.low}`);
            doc.moveDown(1);

            // Alert Details Table
            doc.fontSize(14).font('Helvetica-Bold').text('Alert Details (Top 50)');
            doc.moveDown(0.5);

            const tableAlerts = alertData.slice(0, 50);
            doc.fontSize(8).font('Helvetica');
            
            for (const a of tableAlerts) {
              const line = `[${a.severity?.toUpperCase()}] ${a.type} | ${a.sourceIp}:${a.sourcePort || '?'} → ${a.destIp}:${a.destPort || '?'} | ${a.protocol || 'N/A'} | Confidence: ${a.aiConfidence ? (a.aiConfidence * 100).toFixed(1) + '%' : 'N/A'} | ${new Date(a.createdAt).toLocaleString()}`;
              doc.text(line);
              doc.moveDown(0.2);
            }

            doc.end();
            stream.on('finish', resolve);
            stream.on('error', reject);
          });
        } else if (format === "csv") {
          const csvData = alertData.map(a => ({
            id: a.id,
            type: a.type,
            severity: a.severity,
            sourceIp: a.sourceIp,
            sourcePort: a.sourcePort,
            destIp: a.destIp,
            destPort: a.destPort,
            protocol: a.protocol,
            status: a.status,
            aiConfidence: a.aiConfidence,
            description: a.description,
            createdAt: a.createdAt ? new Date(a.createdAt).toISOString() : '',
          }));
          const parser = new Parser();
          const csv = parser.parse(csvData.length > 0 ? csvData : [{ message: 'No alerts found in the last 30 days' }]);
          await fsPromises.writeFile(filePath, csv, 'utf-8');
        }

        const fileStat = await fsPromises.stat(filePath);

        await db.update(reports)
          .set({ status: "completed", filePath, fileSize: fileStat.size, completedAt: new Date() })
          .where(eq(reports.id, id));

      } catch (error) {
        console.error("Report generation failed:", error);
        await db.update(reports).set({ status: "failed" }).where(eq(reports.id, id));
      }
    }, 0);

    return report;
  }
}

export const reportsService = new ReportsService();
