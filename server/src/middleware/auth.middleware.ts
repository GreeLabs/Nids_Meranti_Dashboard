import { Request, Response, NextFunction } from "express";
import { auth } from "../config/auth";
import { sendError } from "../utils/api-response";
import { db } from "../db";
import { userProfiles } from "../db/schema";
import { eq } from "drizzle-orm";

// Extend Express Request type
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        name: string;
        role: "admin" | "analyst" | "viewer";
      };
      session?: any;
    }
  }
}

export const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
    const sessionData = await auth.api.getSession({
      headers: req.headers
    });

    if (!sessionData || !sessionData.session || !sessionData.user) {
      return sendError(res, "Unauthorized", 401);
    }

    // Fetch user profile for role
    const profile = await db.select().from(userProfiles).where(eq(userProfiles.userId, sessionData.user.id)).limit(1);
    const role = profile.length > 0 ? profile[0].role : "viewer";

    req.user = {
      id: sessionData.user.id,
      email: sessionData.user.email,
      name: sessionData.user.name,
      role: role
    };
    req.session = sessionData.session;

    next();
};

export const requireRole = (...roles: ("admin" | "analyst" | "viewer")[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return sendError(res, "Unauthorized", 401);
    }
    if (!roles.includes(req.user.role)) {
      return sendError(res, "Forbidden: Insufficient permissions", 403);
    }
    next();
  };
};
