import { ConflictException, Inject, Injectable } from "@nestjs/common";
import { and, eq, lt } from "drizzle-orm";
import { DATABASE, type Database } from "../database/database.module.js";
import { idempotencyKeys } from "../database/schema.js";

type JsonObject = Record<string, unknown>;

@Injectable()
export class IdempotencyService {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  async execute<T extends JsonObject>(params: {
    scope: string;
    key?: string;
    requestHash: string;
    work: () => Promise<T>;
    ttlSeconds?: number;
  }): Promise<T> {
    const key = params.key?.trim();
    if (!key) return params.work();
    if (key.length > 255)
      throw new ConflictException("Idempotency-Key 不能超过 255 个字符");

    await this.database
      .delete(idempotencyKeys)
      .where(
        and(
          eq(idempotencyKeys.scope, params.scope),
          eq(idempotencyKeys.key, key),
          lt(idempotencyKeys.expiresAt, new Date()),
        ),
      );

    const [created] = await this.database
      .insert(idempotencyKeys)
      .values({
        scope: params.scope,
        key,
        requestHash: params.requestHash,
        expiresAt: new Date(Date.now() + (params.ttlSeconds ?? 86_400) * 1_000),
      })
      .onConflictDoNothing()
      .returning({ id: idempotencyKeys.id });

    if (!created) {
      const [existing] = await this.database
        .select()
        .from(idempotencyKeys)
        .where(
          and(
            eq(idempotencyKeys.scope, params.scope),
            eq(idempotencyKeys.key, key),
          ),
        );
      if (!existing || existing.requestHash !== params.requestHash) {
        throw new ConflictException("相同幂等键不能用于不同请求");
      }
      if (existing.status === "processing") {
        throw new ConflictException("请求正在处理中，请稍后使用相同幂等键重试");
      }
      return existing.response as T;
    }

    try {
      const value = await params.work();
      await this.database
        .update(idempotencyKeys)
        .set({ status: "completed", response: value })
        .where(eq(idempotencyKeys.id, created.id));
      return value;
    } catch (error) {
      await this.database
        .delete(idempotencyKeys)
        .where(eq(idempotencyKeys.id, created.id));
      throw error;
    }
  }
}
