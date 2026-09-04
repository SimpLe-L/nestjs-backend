import { z } from "zod";
export const assignRoleSchema = z.object({
  roleCode: z.enum(["admin", "member", "viewer"]),
});
export type AssignRoleInput = z.infer<typeof assignRoleSchema>;
