import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { reportService } from "../services/report.service.js";

const router = Router();

router.use(requireAuth);

router.post("/generate", requireRole("admin", "analyst"), async (req, res) => {
  try {
    const report = await reportService.generateReportRecord(req.body);
    res.json({ success: true, data: report });
  } catch (error) {
    console.error("Error in /generate:", error);
    res.status(500).json({ success: false, error: "Internal server error" });
  }
});

router.post("/send-telegram", requireRole("admin", "analyst"), async (req, res) => {
  try {
    const success = await reportService.generateAndSendToTelegram(req.body);
    if (success) {
      res.json({ success: true, message: "Laporan PDF berhasil dikirim ke Telegram." });
    } else {
      res.status(500).json({ success: false, error: "Gagal mengirim laporan PDF ke Telegram." });
    }
  } catch (error) {
    console.error("Error in /send-telegram:", error);
    res.status(500).json({ success: false, error: "Internal server error" });
  }
});

router.get("/", requireRole("admin", "analyst"), async (req, res) => {
  try {
    const reports = await reportService.getReports();
    res.json({ success: true, data: reports });
  } catch (error) {
    console.error("Error in /reports:", error);
    res.status(500).json({ success: false, error: "Internal server error" });
  }
});

router.get("/download/:id", requireRole("admin", "analyst"), async (req, res) => {
  try {
    const { id } = req.params;
    const pdfBuffer = await reportService.generatePdfBuffer(id);
    
    if (pdfBuffer) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename=NIDS_Report_${id}.pdf`);
      res.send(pdfBuffer);
    } else {
      res.status(404).json({ success: false, error: "Report not found or failed to generate." });
    }
  } catch (error) {
    console.error("Error in /download/:id:", error);
    res.status(500).json({ success: false, error: "Internal server error" });
  }
});

export default router;
