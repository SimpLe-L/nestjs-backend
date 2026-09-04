import {
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from "@nestjs/common";
import { and, eq, inArray } from "drizzle-orm";
import { DATABASE, type Database } from "../database/database.module.js";
import {
  permissions,
  rolePermissions,
  roles,
  userRoles,
  users,
} from "../database/schema.js";
import { PERMISSIONS, type PermissionCode } from "./permissions.js";

const permissionDefinitions = [
  [PERMISSIONS.ORGANIZATION_READ, "查看当前组织"],
  [PERMISSIONS.TASK_CREATE, "创建后台任务"],
  [PERMISSIONS.TASK_READ, "查看后台任务"],
  [PERMISSIONS.TASK_MANAGE, "管理后台任务"],
  [PERMISSIONS.USER_MANAGE, "管理组织成员角色"],
] as const;

const roleDefinitions = [
  ["admin", "管理员", permissionDefinitions.map(([code]) => code)],
  [
    "member",
    "成员",
    [
      PERMISSIONS.ORGANIZATION_READ,
      PERMISSIONS.TASK_CREATE,
      PERMISSIONS.TASK_READ,
    ],
  ],
  [
    "viewer",
    "只读成员",
    [PERMISSIONS.ORGANIZATION_READ, PERMISSIONS.TASK_READ],
  ],
] as const;

export interface UserAccess {
  roles: string[];
  permissions: string[];
}

@Injectable()
export class RbacService implements OnModuleInit {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  async onModuleInit(): Promise<void> {
    await this.seedDefaults();
  }

  async getAccess(userId: string): Promise<UserAccess> {
    const rows = await this.database
      .select({ role: roles.code, permission: permissions.code })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .leftJoin(rolePermissions, eq(roles.id, rolePermissions.roleId))
      .leftJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(eq(userRoles.userId, userId));
    return {
      roles: [...new Set(rows.map((row) => row.role))],
      permissions: [
        ...new Set(
          rows.flatMap((row) => (row.permission ? [row.permission] : [])),
        ),
      ],
    };
  }

  async hasPermissions(
    userId: string,
    required: PermissionCode[],
  ): Promise<boolean> {
    const access = await this.getAccess(userId);
    return required.every((permission) =>
      access.permissions.includes(permission),
    );
  }

  async assignRole(
    userId: string,
    organizationId: string,
    roleCode: string,
  ): Promise<UserAccess> {
    const [user] = await this.database
      .select({ id: users.id })
      .from(users)
      .where(
        and(eq(users.id, userId), eq(users.organizationId, organizationId)),
      );
    if (!user) throw new NotFoundException("组织内未找到该用户");
    const roleId = await this.findRoleId(roleCode);
    await this.database
      .insert(userRoles)
      .values({ userId, roleId })
      .onConflictDoNothing();
    return this.getAccess(userId);
  }

  async replaceRoles(
    userId: string,
    organizationId: string,
    roleCodes: string[],
  ): Promise<UserAccess> {
    const [user] = await this.database
      .select({ id: users.id })
      .from(users)
      .where(
        and(eq(users.id, userId), eq(users.organizationId, organizationId)),
      );
    if (!user) throw new NotFoundException("组织内未找到该用户");
    const roleRows = await this.database
      .select({ id: roles.id, code: roles.code })
      .from(roles)
      .where(inArray(roles.code, roleCodes));
    if (roleRows.length !== new Set(roleCodes).size) {
      throw new NotFoundException("包含不存在的角色");
    }
    await this.database.transaction(async (transaction) => {
      await transaction.delete(userRoles).where(eq(userRoles.userId, userId));
      await transaction
        .insert(userRoles)
        .values(roleRows.map((role) => ({ userId, roleId: role.id })));
    });
    return this.getAccess(userId);
  }

  async findRoleId(code: string): Promise<string> {
    const [role] = await this.database
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.code, code));
    if (!role) throw new NotFoundException(`Role ${code} was not found`);
    return role.id;
  }

  private async seedDefaults(): Promise<void> {
    await this.database
      .insert(permissions)
      .values(permissionDefinitions.map(([code, name]) => ({ code, name })))
      .onConflictDoNothing();
    await this.database
      .insert(roles)
      .values(roleDefinitions.map(([code, name]) => ({ code, name })))
      .onConflictDoNothing();

    const allPermissionCodes = permissionDefinitions.map(([code]) => code);
    const [roleRows, permissionRows] = await Promise.all([
      this.database.select({ id: roles.id, code: roles.code }).from(roles),
      this.database
        .select({ id: permissions.id, code: permissions.code })
        .from(permissions)
        .where(inArray(permissions.code, allPermissionCodes)),
    ]);
    const roleIds = new Map(roleRows.map((role) => [role.code, role.id]));
    const permissionIds = new Map(
      permissionRows.map((permission) => [permission.code, permission.id]),
    );
    const assignments = roleDefinitions.flatMap(([roleCode, , codes]) =>
      codes.map((permissionCode) => ({
        roleId: roleIds.get(roleCode)!,
        permissionId: permissionIds.get(permissionCode)!,
      })),
    );
    await this.database
      .insert(rolePermissions)
      .values(assignments)
      .onConflictDoNothing();
  }
}
