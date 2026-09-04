import { z } from "zod";
export const registerSchema = z.object({
  organizationName: z.string().min(2).max(160),
  email: z.string().email().max(320),
  password: z.string().min(12).max(128),
});
export type RegisterInput = z.infer<typeof registerSchema>;
