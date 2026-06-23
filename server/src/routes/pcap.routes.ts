import { Router, Request, Response } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { pcapService, PcapMetadata } from "../services/pcap.service";
import { requireAuth } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/rbac.middleware";
import { sendSuccess, sendError } from "../utils/api-response";
import { env } from "../config/env";
import { logger } from "../utils/logger";
import { uploadLimiter } from "../middleware/rateLimiter";

const router = Router();

// Configure multer for PCAP uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    // Ensure upload dir exists
    if (!fs.existsSync(env.PCAP_UPLOAD_DIR)) {
      fs.mkdirSync(env.PCAP_UPLOAD_DIR, { recursive: true });
    }
    cb(null, env.PCAP_UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ 
  storage: storage,
  limits: { fileSize: 500 * 1024 * 1024 }, // 500MB limit
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext !== '.pcap' && ext !== '.pcapng') {
      return cb(new Error("Only .pcap and .pcapng files are allowed"));
    }
    cb(null, true);
  }
});

/**
 * POST /api/pcap/analyze
 * Analyzes a PCAP file and imports it into the database.
 */
router.post("/analyze", uploadLimiter, requireAuth, requireRole("analyst"), (req: Request, res: Response) => {
  // We use the multer middleware inside the route handler so we can catch its errors
  upload.single("pcapFile")(req, res, async (err: any) => {
    if (err instanceof multer.MulterError) {
      return sendError(res, "File upload error", 400, err);
    } else if (err) {
      return sendError(res, err.message, 400);
    }

    if (!req.file) {
      return sendError(res, "No PCAP file provided", 400);
    }

    const { kabupaten, perangkat, instansi, latitude, longitude, threshold } = req.body;

    if (!kabupaten || !perangkat) {
      // Cleanup uploaded file
      fs.unlinkSync(req.file.path);
      return sendError(res, "Missing required metadata: kabupaten, perangkat", 400);
    }

    const metadata: PcapMetadata = {
      kabupaten,
      perangkat,
      instansi: instansi || "",
      latitude: latitude ? parseFloat(latitude) : 0,
      longitude: longitude ? parseFloat(longitude) : 0,
      threshold: threshold ? parseFloat(threshold) : 0.5
    };

    try {
      logger.info(`Starting analysis for uploaded file ${req.file.filename} from user ${req.user?.email}`);
      const summary = await pcapService.processPcapFile(req.file.path, metadata);
      return sendSuccess(res, summary, "PCAP successfully analyzed and imported");
    } catch (error: any) {
      logger.error("Analysis failed:", error);
      return sendError(res, "Failed to analyze PCAP file", 500, error.message);
    }
  });
});

export default router;
