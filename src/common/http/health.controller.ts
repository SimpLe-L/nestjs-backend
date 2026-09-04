import {
  Controller,
  Get,
  Inject,
  SerializeOptions,
  StandardSchemaSerializerInterceptor,
  UseInterceptors,
} from "@nestjs/common";
import type { Redis } from "ioredis";
import { sql } from "drizzle-orm";
import { DATABASE, type Database } from "../database/database.module.js";
import { REDIS } from "../redis/redis.module.js";
import { Public } from "../auth/public.decorator.js";
import { z } from "zod";

const healthResponseSchema = z.object({
  status: z.literal("ok"),
  dependencies: z.object({ postgres: z.string(), redis: z.string() }),
});

@Public()
@Controller("health")
export class HealthController {
  constructor(
    @Inject(DATABASE) private readonly database: Database,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Get()
  @UseInterceptors(StandardSchemaSerializerInterceptor)
  @SerializeOptions({ schema: healthResponseSchema })
  async check(): Promise<{
    status: "ok";
    dependencies: { postgres: string; redis: string };
  }> {
    await this.database.execute(sql`select 1`);
    const redis = await this.redis.ping();
    return { status: "ok", dependencies: { postgres: "ok", redis } };
  }
}
