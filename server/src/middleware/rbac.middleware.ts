import { Request, Response, NextFunction } from "express";
import { sendError } from "../utils/api-response";

type Role = "admin" | "analyst" | "viewer";

const roleHierarchy: Record<Role, number> = {
  admin: 3,
  analyst: 2,
  viewer: 1
};

export const requireRole = (requiredRole: Role) => {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return sendError(res, "Unauthorized", 401);
    }

    const userRoleValue = roleHierarchy[req.user.role];
    const requiredRoleValue = roleHierarchy[requiredRole];

    if (userRoleValue < requiredRoleValue) {
      return sendError(res, "Forbidden: Insufficient permissions", 403);
    }

    next();
  };
};
