import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import type { AuthenticatedUser } from "../auth/auth.types.js";
import {
  REQUIRED_PERMISSIONS_KEY,
  type PermissionCode,
} from "./permissions.js";
import { RbacService } from "./rbac.service.js";

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly rbac: RbacService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<PermissionCode[]>(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required?.length) return true;
    const user = context.switchToHttp().getRequest<Request>().user as
      AuthenticatedUser | undefined;
    if (!user || !(await this.rbac.hasPermissions(user.sub, required))) {
      throw new ForbiddenException("当前账号没有执行此操作的权限");
    }
    return true;
  }
}
