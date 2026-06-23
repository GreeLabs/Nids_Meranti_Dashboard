import { Request, Response, NextFunction } from "express";
import { logger } from "../utils/logger";
import { sendError } from "../utils/api-response";

export function errorHandler(err: any, req: Request, res: Response, next: NextFunction) {
  logger.error(err);
  
  const statusCode = err.statusCode || 500;
  const message = err.message || "Internal Server Error";
  
  sendError(res, message, statusCode, process.env.NODE_ENV === "development" ? err : undefined);
}
