import { z } from "zod";
export const setRolesSchema = z.object({
  roleCodes: z.array(z.enum(["admin", "member", "viewer"])).min(1),
});
export type SetRolesInput = z.infer<typeof setRolesSchema>;
