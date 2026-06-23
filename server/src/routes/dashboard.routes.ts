import { Router, Request, Response } from "express";
import { DashboardService } from "../services/dashboard.service";
import { sendSuccess, sendError } from "../utils/api-response";
import { requireAuth } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/rbac.middleware";

const router = Router();

// Require auth for all dashboard routes
router.use(requireAuth);

router.get("/stats", async (req: Request, res: Response) => {
  try {
    const stats = await DashboardService.getStats();
    return sendSuccess(res, stats);
  } catch (error: any) {
    console.error("Error fetching dashboard stats:", error);
    return sendError(res, error.message);
  }
});

router.get("/alerts-by-severity", async (req: Request, res: Response) => {
  try {
    const alerts = await DashboardService.getAlertsBySeverity();
    return sendSuccess(res, alerts);
  } catch (error: any) {
    console.error("Error fetching alerts by severity:", error);
    return sendError(res, error.message);
  }
});

router.get("/recent-threats", async (req: Request, res: Response) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 5;
    const threats = await DashboardService.getRecentThreats(limit);
    return sendSuccess(res, threats);
  } catch (error: any) {
    console.error("Error fetching recent threats:", error);
    return sendError(res, error.message);
  }
});

router.get("/packet-stats", async (req: Request, res: Response) => {
  try {
    const stats = await DashboardService.getPacketStats();
    return sendSuccess(res, stats);
  } catch (error: any) {
    console.error("Error fetching packet stats:", error);
    return sendError(res, error.message);
  }
});

router.get("/threat-trends", async (req: Request, res: Response) => {
  try {
    const range = (req.query.range as string) || 'today';
    const data = await DashboardService.getThreatTrends(range);
    return sendSuccess(res, data);
  } catch (error: any) {
    console.error("Error fetching threat trends:", error);
    return sendError(res, error.message);
  }
});

router.post("/scan", requireRole("admin"), async (req: Request, res: Response) => {
  try {
    // Stub implementation
    setTimeout(() => {
      // Simulate scan completion
    }, 2000);
    return sendSuccess(res, { message: "Scan initiated successfully." });
  } catch (error: any) {
    return sendError(res, error.message);
  }
});

router.post("/isolate", requireRole("admin"), async (req: Request, res: Response) => {
  try {
    const { ip } = req.body;
    // Stub implementation
    return sendSuccess(res, { message: `IP ${ip || 'target'} has been isolated successfully.` });
  } catch (error: any) {
    return sendError(res, error.message);
  }
});

export const dashboardRoutes = router;
