import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { desc, eq } from "drizzle-orm";
import {
  DATABASE,
  type Database,
} from "../../common/database/database.module.js";
import { organizations } from "../../common/database/schema.js";
import type { CreateOrganizationInput } from "./schemas/create-organization.schema.js";

@Injectable()
export class OrganizationsService {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  async create(input: CreateOrganizationInput) {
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
