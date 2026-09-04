import { SetMetadata } from "@nestjs/common";
import {
  REQUIRED_PERMISSIONS_KEY,
  type PermissionCode,
} from "./permissions.js";

export const RequirePermissions = (...permissions: PermissionCode[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);
