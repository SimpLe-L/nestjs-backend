import { Body, Controller, Get, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { CurrentUser } from "../../common/auth/current-user.decorator";
import type { AuthenticatedUser } from "../../common/auth/auth.types";
import { RbacService } from "../../common/rbac/rbac.service";
import { Public } from "../../common/auth/public.decorator";
import { AuthService } from "./auth.service";
import { LoginDto } from "./dto/login.dto";
import { RegisterDto } from "./dto/register.dto";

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
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  register(@Body() input: RegisterDto) {
    return this.authService.register(input);
  }

  @Public()
  @Post("login")
  @ApiOperation({ summary: "Login and receive a JWT access token" })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  login(@Body() input: LoginDto) {
    return this.authService.login(input);
  }

  @Get("me")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Return the JWT-authenticated user" })
  async me(@CurrentUser() user: AuthenticatedUser) {
    return { ...user, ...(await this.rbac.getAccess(user.sub)) };
  }
}
