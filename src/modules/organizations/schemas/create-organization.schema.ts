import { z } from "zod";
export const createOrganizationSchema = z.object({
  name: z.string().min(2).max(160),
});
export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
