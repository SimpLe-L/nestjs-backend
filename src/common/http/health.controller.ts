import { Controller, Get, Inject } from "@nestjs/common";
import type Redis from "ioredis";
import { sql } from "drizzle-orm";
import { DATABASE, type Database } from "../database/database.module";
import { REDIS } from "../redis/redis.module";
import { Public } from "../auth/public.decorator";

@Public()
@Controller("health")
export class HealthController {
  constructor(
    @Inject(DATABASE) private readonly database: Database,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Get()
  async check(): Promise<{
    status: "ok";
    dependencies: { postgres: string; redis: string };
  }> {
    await this.database.execute(sql`select 1`);
    const redis = await this.redis.ping();
    return { status: "ok", dependencies: { postgres: "ok", redis } };
  }
}
