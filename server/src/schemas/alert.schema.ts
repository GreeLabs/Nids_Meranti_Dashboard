import { z } from "zod";

export const updateAlertStatusSchema = z.object({
  body: z.object({
    status: z.enum(["new", "acknowledged", "investigating", "resolved", "dismissed"]),
  })
});

export const createAlertRuleSchema = z.object({
  body: z.object({
    name: z.string().min(1),
    condition: z.record(z.any()),
    severity: z.enum(["critical", "high", "medium", "low"])
  })
});
