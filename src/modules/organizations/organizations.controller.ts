import { Controller, Get } from "@nestjs/common";
import { CurrentUser } from "../../common/auth/current-user.decorator.js";
import type { AuthenticatedUser } from "../../common/auth/auth.types.js";
import { PERMISSIONS } from "../../common/rbac/permissions.js";
import { RequirePermissions } from "../../common/rbac/require-permissions.decorator.js";
import { OrganizationsService } from "./organizations.service.js";

@Controller("v1/organizations")
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Get("me")
  @RequirePermissions(PERMISSIONS.ORGANIZATION_READ)
  getCurrentOrganization(@CurrentUser() user: AuthenticatedUser) {
    return this.organizationsService.findById(user.organizationId);
  }
}
