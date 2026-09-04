import {
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import {
  DATABASE,
  type Database,
} from "../../common/database/database.module.js";
import {
  organizations,
  userRoles,
  users,
} from "../../common/database/schema.js";
import { RbacService } from "../../common/rbac/rbac.service.js";
import type { AuthenticatedUser } from "../../common/auth/auth.types.js";
import type { LoginInput } from "./schemas/login.schema.js";
import type { RegisterInput } from "./schemas/register.schema.js";

@Injectable()
export class AuthService {
  constructor(
    @Inject(DATABASE) private readonly database: Database,
    private readonly jwtService: JwtService,
    private readonly rbac: RbacService,
  ) {}

  async register(input: RegisterInput) {
    const email = input.email.toLowerCase();
    const passwordHash = await bcrypt.hash(input.password, 12);
    const adminRoleId = await this.rbac.findRoleId("admin");
    try {
      const user = await this.database.transaction(async (transaction) => {
        const [organization] = await transaction
          .insert(organizations)
          .values({ name: input.organizationName })
          .returning();
        const [createdUser] = await transaction
          .insert(users)
          .values({ organizationId: organization.id, email, passwordHash })
          .returning();
        await transaction
          .insert(userRoles)
          .values({ userId: createdUser.id, roleId: adminRoleId });
        return createdUser;
      });
      return this.issueToken(user);
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        throw new ConflictException("该邮箱已注册");
      }
      throw error;
    }
  }

  async login(input: LoginInput) {
    const email = input.email.toLowerCase();
    const [user] = await this.database
      .select()
      .from(users)
      .where(eq(users.email, email));
    if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
      throw new UnauthorizedException("邮箱或密码错误");
    }
    return this.issueToken(user);
  }

  private async issueToken(user: typeof users.$inferSelect) {
    const payload: AuthenticatedUser = {
      sub: user.id,
      email: user.email,
      organizationId: user.organizationId,
    };
    const access = await this.rbac.getAccess(user.id);
    return {
      accessToken: await this.jwtService.signAsync(payload),
      tokenType: "Bearer",
      user: { ...payload, ...access },
    };
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    );
  }
}
