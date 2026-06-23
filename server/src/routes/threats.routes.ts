import { Router, Request, Response } from "express";
import { threatsService } from "../services/threats.service.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { sendSuccess, sendError } from "../utils/api-response.js";

const router = Router();

router.use(requireAuth);

router.get("/", async (req: Request, res: Response) => {
  try {
    const data = await threatsService.getThreatSources();
    return sendSuccess(res, data);
  } catch (error: any) {
    return sendError(res, error.message);
  }
});

router.get("/geo-stats", async (req: Request, res: Response) => {
  try {
    const data = await threatsService.getGeoStats();
    return sendSuccess(res, data);
  } catch (error: any) {
    return sendError(res, error.message);
  }
});

router.get("/:id", async (req: Request, res: Response) => {
  try {
    const data = await threatsService.getThreatSourceById(req.params.id);
    if (!data) return sendError(res, "Threat source not found", 404);
    return sendSuccess(res, data);
  } catch (error: any) {
    return sendError(res, error.message);
  }
});

router.post("/", async (req: Request, res: Response) => {
  try {
    const data = await threatsService.createThreatSource(req.body);
    return sendSuccess(res, data, 201);
  } catch (error: any) {
    return sendError(res, error.message);
  }
});

router.patch("/:id", async (req: Request, res: Response) => {
  try {
    const data = await threatsService.updateThreatSource(req.params.id, req.body);
    if (!data) return sendError(res, "Threat source not found", 404);
    return sendSuccess(res, data);
  } catch (error: any) {
    return sendError(res, error.message);
  }
});

router.delete("/:id", async (req: Request, res: Response) => {
  try {
    await threatsService.deleteThreatSource(req.params.id);
    return sendSuccess(res, { deleted: true });
  } catch (error: any) {
    return sendError(res, error.message);
  }
});

export default router;
