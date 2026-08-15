export const PERMISSIONS = {
  ORGANIZATION_READ: "organization:read",
  TASK_CREATE: "task:create",
  TASK_READ: "task:read",
  TASK_MANAGE: "task:manage",
  USER_MANAGE: "user:manage",
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const REQUIRED_PERMISSIONS_KEY = "requiredPermissions";
