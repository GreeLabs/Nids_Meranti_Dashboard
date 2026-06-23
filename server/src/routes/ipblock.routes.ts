import { Router } from "express";
import { ipBlockService } from "../services/ipBlock.service.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { z } from "zod";
import { validateRequest } from "../middleware/validate.middleware.js";

const router = Router();

// Apply auth middleware to all routes
router.use(requireAuth);

const blockIpSchema = z.object({
  body: z.object({
    ipAddress: z.string().ip(),
    reason: z.string().optional(),
    durationHours: z.number().optional()
  })
});

router.get("/", requireRole("analyst", "admin"), async (req, res) => {
  try {
    const blocked = await ipBlockService.getBlockedIps();
    res.json({ success: true, data: blocked });
  } catch (error) {
    console.error("Failed to fetch blocked IPs:", error);
    res.status(500).json({ success: false, error: "Internal Server Error" });
  }
});

router.post("/", requireRole("analyst", "admin"), validateRequest(blockIpSchema), async (req, res) => {
  try {
    const { ipAddress, reason, durationHours } = req.body;
    let expiresAt;
    if (durationHours) {
      expiresAt = new Date();
      expiresAt.setHours(expiresAt.getHours() + durationHours);
    }

    const blocked = await ipBlockService.blockIp(
      ipAddress, 
      reason, 
      req.user ? req.user.id : "system", 
      expiresAt
    );
    res.json({ success: true, data: blocked });
  } catch (error: any) {
    if (error.message.includes("already blocked")) {
      return res.status(409).json({ success: false, error: error.message });
    }
    console.error("Failed to block IP:", error);
    res.status(500).json({ success: false, error: "Internal Server Error" });
  }
});

router.delete("/:ip", requireRole("admin"), async (req, res) => {
  try {
    const { ip } = req.params;
    await ipBlockService.unblockIp(ip);
    res.json({ success: true, message: `IP ${ip} has been unblocked.` });
  } catch (error: any) {
    if (error.message.includes("not currently blocked")) {
      return res.status(404).json({ success: false, error: error.message });
    }
    console.error("Failed to unblock IP:", error);
    res.status(500).json({ success: false, error: "Internal Server Error" });
  }
});

export default router;
