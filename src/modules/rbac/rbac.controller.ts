import { Body, Controller, Get, Param, Post, Put } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../common/auth/current-user.decorator";
import type { AuthenticatedUser } from "../../common/auth/auth.types";
import { PERMISSIONS } from "../../common/rbac/permissions";
import { RequirePermissions } from "../../common/rbac/require-permissions.decorator";
import { RbacService } from "../../common/rbac/rbac.service";
import { AssignRoleDto } from "./dto/assign-role.dto";
import { SetRolesDto } from "./dto/set-roles.dto";

@ApiTags("RBAC")
@ApiBearerAuth()
@Controller("v1/rbac")
export class RbacController {
  constructor(private readonly rbac: RbacService) {}

  @Get("me")
  @ApiOperation({ summary: "Return current roles and permissions" })
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.rbac.getAccess(user.sub);
  }

  @Post("users/:userId/roles")
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiOperation({
    summary: "Grant a role to a user in the current organization",
  })
  assignRole(
    @Param("userId") userId: string,
    @Body() input: AssignRoleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rbac.assignRole(userId, user.organizationId, input.roleCode);
  }

  @Put("users/:userId/roles")
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiOperation({
    summary:
      "Replace every role assigned to a user in the current organization",
  })
  replaceRoles(
    @Param("userId") userId: string,
    @Body() input: SetRolesDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rbac.replaceRoles(userId, user.organizationId, input.roleCodes);
  }
}
