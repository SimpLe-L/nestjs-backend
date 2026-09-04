import { Body, Controller, Get, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { CurrentUser } from "../../common/auth/current-user.decorator.js";
import type { AuthenticatedUser } from "../../common/auth/auth.types.js";
import { RbacService } from "../../common/rbac/rbac.service.js";
import { Public } from "../../common/auth/public.decorator.js";
import { AuthService } from "./auth.service.js";
import { loginSchema, type LoginInput } from "./schemas/login.schema.js";
import {
  registerSchema,
  type RegisterInput,
} from "./schemas/register.schema.js";

@ApiTags("Authentication")
@Controller("v1/auth")
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly rbac: RbacService,
  ) {}

  @Public()
  @Post("register")
  @ApiOperation({ summary: "Register an organization and administrator" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["organizationName", "email", "password"],
      properties: {
        organizationName: {
          type: "string",
          minLength: 2,
          maxLength: 160,
          example: "Acme",
        },
        email: { type: "string", format: "email", example: "admin@acme.test" },
        password: {
          type: "string",
          minLength: 12,
          maxLength: 128,
          example: "a-long-local-password",
        },
      },
    },
  })
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  register(@Body({ schema: registerSchema }) input: RegisterInput) {
    return this.authService.register(input);
  }

  @Public()
  @Post("login")
  @ApiOperation({ summary: "Login and receive a JWT access token" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["email", "password"],
      properties: {
        email: { type: "string", format: "email", example: "admin@acme.test" },
        password: {
          type: "string",
          minLength: 1,
          maxLength: 128,
          example: "a-long-local-password",
        },
      },
    },
  })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  login(@Body({ schema: loginSchema }) input: LoginInput) {
    return this.authService.login(input);
  }

  @Get("me")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Return the JWT-authenticated user" })
  async me(@CurrentUser() user: AuthenticatedUser) {
    return { ...user, ...(await this.rbac.getAccess(user.sub)) };
  }
}
