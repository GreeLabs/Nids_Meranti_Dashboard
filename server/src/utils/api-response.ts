import { Response } from "express";

export function sendSuccess(res: Response, data: any, message = "Success", statusCode = 200) {
  return res.status(statusCode).json({
    success: true,
    message,
    data
  });
}

export function sendError(res: Response, message = "An error occurred", statusCode = 500, errorDetails?: any) {
  return res.status(statusCode).json({
    success: false,
    message,
    error: errorDetails
  });
}
