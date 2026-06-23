import { Router, Request, Response } from "express";
import { AlertsService } from "../services/alerts.service";
import { alertStatusEnum } from "../db/schema/alerts";
import { sendSuccess, sendError } from "../utils/api-response";
import { requireAuth } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/rbac.middleware";
import { validateRequest } from "../middleware/validate.middleware";
import { updateAlertStatusSchema, createAlertRuleSchema } from "../schemas/alert.schema";

const router = Router();

// Require auth for all alert routes
router.use(requireAuth);

router.get("/", async (req: Request, res: Response) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
    const offset = req.query.offset ? parseInt(req.query.offset as string, 10) : 0;
    const alertsData = await AlertsService.getAlerts(limit, offset);
    return sendSuccess(res, alertsData);
  } catch (error: any) {
    console.error("Error fetching alerts:", error);
    return sendError(res, error.message);
  }
});

router.get("/export", async (req: Request, res: Response) => {
  try {
    const alertsData = await AlertsService.getAlerts(1000, 0); // Export up to 1000 alerts
    if (!alertsData.length) {
      return res.status(404).send("No data to export");
    }

    // Convert to CSV
    const headers = ["ID", "Waktu", "Tipe Ancaman", "IP Sumber", "IP Tujuan", "Protokol", "Severity", "Status", "Confidence"];
    const csvRows = alertsData.map(a => 
      [a.id, a.createdAt, a.alertType, a.sourceIp, a.destIp, a.protocol, a.severity, a.status, a.confidence].join(",")
    );
    const csvString = [headers.join(","), ...csvRows].join("\n");

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", "attachment; filename=alerts_export.csv");
    return res.send(csvString);
  } catch (error: any) {
    console.error("Error exporting alerts:", error);
    return sendError(res, error.message);
  }
});

router.get("/rules", async (req: Request, res: Response) => {
  try {
    const rules = await AlertsService.getAlertRules();
    return sendSuccess(res, rules);
  } catch (error: any) {
    console.error("Error fetching alert rules:", error);
    return sendError(res, error.message);
  }
});

router.post("/rules", requireRole("admin"), validateRequest(createAlertRuleSchema), async (req: Request, res: Response) => {
  try {
    const data = req.body;
    // Basic validation, depending on auth we'd get createdBy from session
    if (!data.name || !data.condition || !data.severity) {
      return res.status(400).json({ error: "Missing required fields" });
    }
    // hardcode createdBy for now if not provided, or expect it from middleware
    // we assume it's passed or middleware handles it.
    if (!data.createdBy) {
      // Mock user id or error
      return res.status(400).json({ error: "Missing createdBy user ID" });
    }

    const newRule = await AlertsService.createAlertRule(data);
    return sendSuccess(res, newRule, "Created", 201);
  } catch (error: any) {
    console.error("Error creating alert rule:", error);
    return sendError(res, error.message);
  }
});

router.get("/:id", async (req: Request, res: Response) => {
  try {
    const alert = await AlertsService.getAlertById(req.params.id as string);
    if (!alert) {
      return sendError(res, "Alert not found", 404);
    }
    return sendSuccess(res, alert);
  } catch (error: any) {
    console.error("Error fetching alert by id:", error);
    return sendError(res, error.message);
  }
});

router.patch("/:id/status", requireRole("analyst"), validateRequest(updateAlertStatusSchema), async (req: Request, res: Response) => {
  try {
    const { status, userId } = req.body;
    
    if (!(alertStatusEnum.enumValues as readonly string[]).includes(status)) {
      return sendError(res, "Invalid status value", 400);
    }

    const updatedAlert = await AlertsService.updateAlertStatus(req.params.id as string, status, userId);
    if (!updatedAlert) {
      return sendError(res, "Alert not found", 404);
    }
    
    return sendSuccess(res, updatedAlert);
  } catch (error: any) {
    console.error("Error updating alert status:", error);
    return sendError(res, error.message);
  }
});

export const alertsRoutes = router;
