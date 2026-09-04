import { z } from "zod";

export const createTaskSchema = z.object({
  type: z.string().min(2).max(80),
  payload: z.record(z.string(), z.unknown()).optional(),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
