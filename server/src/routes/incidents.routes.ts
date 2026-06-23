import { Router, Request, Response } from "express";
import { incidentsService } from "../services/incidents.service.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { sendSuccess, sendError } from "../utils/api-response.js";
import { validateRequest } from "../middleware/validate.middleware.js";
import { createIncidentSchema, updateIncidentSchema, addTimelineEntrySchema } from "../schemas/incident.schema.js";

const router = Router();

router.use(requireAuth);

router.get("/", async (req: Request, res: Response) => {
  try {
    const data = await incidentsService.getIncidents();
    return sendSuccess(res, data);
  } catch (error: any) {
    return sendError(res, error.message);
  }
});

router.get("/export", async (req: Request, res: Response) => {
  try {
    const data = await incidentsService.getIncidents(1000, 0);
    if (!data.length) return res.status(404).send("No data to export");

    const headers = ["ID", "Waktu", "Judul", "Severity", "Status", "Tipe Serangan", "Deskripsi", "Resolusi"];
    const csvRows = data.map(i => 
      [
        i.id, 
        i.createdAt, 
        `"${i.title || ''}"`, 
        i.severity, 
        i.status, 
        i.attackType, 
        `"${(i.description || '').replace(/"/g, '""')}"`, 
        `"${(i.resolution || '').replace(/"/g, '""')}"`
      ].join(",")
    );
    const csvString = [headers.join(","), ...csvRows].join("\n");

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", "attachment; filename=incidents_export.csv");
    return res.send(csvString);
  } catch (error: any) {
    return sendError(res, error.message);
  }
});

router.get("/:id", async (req: Request, res: Response) => {
  try {
    const data = await incidentsService.getIncidentById(req.params.id);
    if (!data) return sendError(res, "Incident not found", 404);
    return sendSuccess(res, data);
  } catch (error: any) {
    return sendError(res, error.message);
  }
});

router.post("/", validateRequest(createIncidentSchema), async (req: Request, res: Response) => {
  try {
    const data = await incidentsService.createIncident(req.body);
    return sendSuccess(res, data, 201);
  } catch (error: any) {
    return sendError(res, error.message);
  }
});

router.patch("/:id", validateRequest(updateIncidentSchema), async (req: Request, res: Response) => {
  try {
    const data = await incidentsService.updateIncident(req.params.id, req.body);
    if (!data) return sendError(res, "Incident not found", 404);
    return sendSuccess(res, data);
  } catch (error: any) {
    return sendError(res, error.message);
  }
});

router.delete("/:id", async (req: Request, res: Response) => {
  try {
    await incidentsService.deleteIncident(req.params.id);
    return sendSuccess(res, { deleted: true });
  } catch (error: any) {
    return sendError(res, error.message);
  }
});

router.get("/:id/timeline", async (req: Request, res: Response) => {
  try {
    const data = await incidentsService.getIncidentTimeline(req.params.id);
    return sendSuccess(res, data);
  } catch (error: any) {
    return sendError(res, error.message);
  }
});

router.post("/:id/timeline", validateRequest(addTimelineEntrySchema), async (req: Request, res: Response) => {
  try {
    const data = await incidentsService.addTimelineEntry({
      ...req.body,
      incidentId: req.params.id
    });
    return sendSuccess(res, data, 201);
  } catch (error: any) {
    return sendError(res, error.message);
  }
});

export default router;
