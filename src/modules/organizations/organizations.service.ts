import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { desc, eq } from "drizzle-orm";
import { DATABASE, type Database } from "../../common/database/database.module";
import { organizations } from "../../common/database/schema";
import type { CreateOrganizationDto } from "./dto/create-organization.dto";

@Injectable()
export class OrganizationsService {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  async create(input: CreateOrganizationDto) {
    const [organization] = await this.database
      .insert(organizations)
      .values({ name: input.name })
      .returning();
    return organization;
  }

  async list() {
    return this.database
      .select()
      .from(organizations)
      .orderBy(desc(organizations.createdAt));
  }

  async findById(id: string) {
    const [organization] = await this.database
      .select()
      .from(organizations)
      .where(eq(organizations.id, id));
    if (!organization) {
      throw new NotFoundException(`Organization ${id} was not found`);
    }
    return organization;
  }
}
