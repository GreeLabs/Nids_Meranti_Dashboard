import { z } from "zod";

export const createIncidentSchema = z.object({
  body: z.object({
    title: z.string().min(1),
    description: z.string().optional(),
    severity: z.enum(["critical", "high", "medium", "low"]),
    status: z.enum(["open", "investigating", "contained", "resolved", "closed"]).optional(),
    type: z.string().optional(),
    sourceIp: z.string().optional(),
    assigneeId: z.string().optional(),
    affectedSystems: z.array(z.string()).optional(),
    relatedAlertIds: z.array(z.string().uuid()).optional()
  })
});

export const updateIncidentSchema = z.object({
  body: z.object({
    title: z.string().min(1).optional(),
    description: z.string().optional(),
    severity: z.enum(["critical", "high", "medium", "low"]).optional(),
    status: z.enum(["open", "investigating", "contained", "resolved", "closed"]).optional(),
    type: z.string().optional(),
    sourceIp: z.string().optional(),
    assigneeId: z.string().optional(),
    affectedSystems: z.array(z.string()).optional(),
    relatedAlertIds: z.array(z.string().uuid()).optional()
  })
});

export const addTimelineEntrySchema = z.object({
  body: z.object({
    userId: z.string().optional(),
    action: z.string().min(1),
    details: z.string().optional()
  })
});
