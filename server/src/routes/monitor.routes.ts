import { Router, Request, Response } from "express";
import { monitorService } from "../services/monitor.service";
import { requireAuth } from "../middleware/auth.middleware";
import { sendSuccess, sendError } from "../utils/api-response";

const router = Router();

router.use(requireAuth);

router.get("/packets", async (req: Request, res: Response) => {
  try {
    const data = await monitorService.getRecentPackets();
    return sendSuccess(res, data);
  } catch (error: any) {
    return sendError(res, error.message);
  }
});

router.get("/stats", async (req: Request, res: Response) => {
  try {
    const data = await monitorService.getNetworkStats();
    return sendSuccess(res, data);
  } catch (error: any) {
    return sendError(res, error.message);
  }
});

export default router;
