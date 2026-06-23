import { Router } from "express";
import { db } from "../db/index.js";
import { user } from "../db/schema/index.js";
import { eq } from "drizzle-orm";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { auth } from "../config/auth.js";

const router = Router();

// Only admin can access user management
router.use(requireAuth, requireRole("admin"));

// Get all users
router.get("/", async (req, res) => {
  try {
    const users = await db.select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
    }).from(user);
    
    res.json({ success: true, data: users });
  } catch (error) {
    console.error("Failed to fetch users:", error);
    res.status(500).json({ success: false, error: "Internal Server Error" });
  }
});

// Invite / Create user
router.post("/invite", async (req, res) => {
  try {
    const { name, email, role, password } = req.body;
    
    // Check if user already exists
    const existing = await db.select().from(user).where(eq(user.email, email));
    if (existing.length > 0) {
      return res.status(409).json({ success: false, error: "Email already in use" });
    }

    // Use better-auth admin API (we can use auth.api.signUpEmail for server-side creation if admin plugin is active, 
    // or just directly use auth.api.signUpEmail with a mocked request)
    // Actually, Better Auth doesn't expose a simple server-side create without request context easily unless configured.
    // For simplicity, we can just insert into the DB directly, or use auth plugin.
    
    // Better to use auth.api.signUpEmail if we pass headers, but since we are admin, we can insert directly to DB if we hash password.
    // Wait, Better Auth requires specific password hashing (usually bcrypt or argon2).
    // Let's use auth.api.signUpEmail 
    
    const newUser = await auth.api.signUpEmail({
      body: {
        name,
        email,
        password: password || "Meranti@123", // default password
      }
    });

    if (!newUser || !newUser.user) {
      throw new Error("Failed to create user via Better Auth");
    }

    // Update role
    await db.update(user).set({ role: role || "viewer" }).where(eq(user.id, newUser.user.id));

    res.json({ success: true, data: { ...newUser.user, role: role || "viewer" } });
  } catch (error: any) {
    console.error("Failed to invite user:", error);
    res.status(500).json({ success: false, error: error.message || "Internal Server Error" });
  }
});

// Update role
router.patch("/:id/role", async (req, res) => {
  try {
    const { id } = req.params;
    const { role } = req.body;
    
    await db.update(user).set({ role }).where(eq(user.id, id));
    res.json({ success: true, message: "Role updated" });
  } catch (error) {
    console.error("Failed to update role:", error);
    res.status(500).json({ success: false, error: "Internal Server Error" });
  }
});

// Delete / Deactivate user
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    // Prevent deleting oneself
    if (req.user?.id === id) {
      return res.status(400).json({ success: false, error: "Cannot delete your own account" });
    }

    await db.delete(user).where(eq(user.id, id));
    res.json({ success: true, message: "User deleted" });
  } catch (error) {
    console.error("Failed to delete user:", error);
    res.status(500).json({ success: false, error: "Internal Server Error" });
  }
});

export default router;
