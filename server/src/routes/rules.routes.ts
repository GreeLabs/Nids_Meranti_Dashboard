import { Router } from "express";
import { db } from "../db/index.js";
import { alertRules } from "../db/schema/index.js";
import { eq } from "drizzle-orm";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";

const router = Router();

router.use(requireAuth);

router.get("/", async (req, res) => {
  try {
    const rules = await db.select().from(alertRules);
    res.json({ success: true, data: rules });
  } catch (error) {
    console.error("Failed to fetch rules:", error);
    res.status(500).json({ success: false, error: "Internal Server Error" });
  }
});

router.post("/", requireRole("analyst", "admin"), async (req, res) => {
  try {
    const { name, description, condition, severity, enabled } = req.body;
    
    const [rule] = await db.insert(alertRules).values({
      name,
      description,
      condition,
      severity,
      enabled: enabled ?? true,
      createdBy: req.user?.id || "system"
    }).returning();
    
    res.json({ success: true, data: rule });
  } catch (error) {
    console.error("Failed to create rule:", error);
    res.status(500).json({ success: false, error: "Internal Server Error" });
  }
});

router.patch("/:id", requireRole("analyst", "admin"), async (req, res) => {
  try {
    const { id } = req.params;
    const { enabled } = req.body;
    
    const [rule] = await db.update(alertRules)
      .set({ enabled, updatedAt: new Date() })
      .where(eq(alertRules.id, id))
      .returning();
      
    res.json({ success: true, data: rule });
  } catch (error) {
    console.error("Failed to update rule:", error);
    res.status(500).json({ success: false, error: "Internal Server Error" });
  }
});

router.delete("/:id", requireRole("analyst", "admin"), async (req, res) => {
  try {
    const { id } = req.params;
    await db.delete(alertRules).where(eq(alertRules.id, id));
    res.json({ success: true, message: "Rule deleted" });
  } catch (error) {
    console.error("Failed to delete rule:", error);
    res.status(500).json({ success: false, error: "Internal Server Error" });
  }
});

export default router;
