import { Body, Controller, Get, Param, Post, Put } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../common/auth/current-user.decorator.js";
import type { AuthenticatedUser } from "../../common/auth/auth.types.js";
import { PERMISSIONS } from "../../common/rbac/permissions.js";
import { RequirePermissions } from "../../common/rbac/require-permissions.decorator.js";
import { RbacService } from "../../common/rbac/rbac.service.js";
import {
  assignRoleSchema,
  type AssignRoleInput,
} from "./schemas/assign-role.schema.js";
import {
  setRolesSchema,
  type SetRolesInput,
} from "./schemas/set-roles.schema.js";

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
  @ApiBody({
    schema: {
      type: "object",
      required: ["roleCode"],
      properties: {
        roleCode: {
          type: "string",
          enum: ["admin", "member", "viewer"],
          example: "viewer",
        },
      },
    },
  })
  assignRole(
    @Param("userId") userId: string,
    @Body({ schema: assignRoleSchema }) input: AssignRoleInput,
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
  @ApiBody({
    schema: {
      type: "object",
      required: ["roleCodes"],
      properties: {
        roleCodes: {
          type: "array",
          minItems: 1,
          items: { type: "string", enum: ["admin", "member", "viewer"] },
          example: ["member"],
        },
      },
    },
  })
  replaceRoles(
    @Param("userId") userId: string,
    @Body({ schema: setRolesSchema }) input: SetRolesInput,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rbac.replaceRoles(userId, user.organizationId, input.roleCodes);
  }
}
