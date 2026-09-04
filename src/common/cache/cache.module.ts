import { Global, Inject, Injectable, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHash, randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import { REDIS } from "../redis/redis.module.js";

export const CACHE = Symbol("CACHE");

@Injectable()
export class CacheService {
  private readonly defaultTtlSeconds: number;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    config: ConfigService,
  ) {
    this.defaultTtlSeconds = config.getOrThrow<number>(
      "CACHE_DEFAULT_TTL_SECONDS",
    );
  }

  async get<T>(key: string): Promise<T | null> {
    const value = await this.redis.get(this.namespaced(key));
    return value === null ? null : (JSON.parse(value) as T);
  }

  async set<T>(
    key: string,
    value: T,
    ttlSeconds = this.defaultTtlSeconds,
  ): Promise<void> {
    await this.redis.set(
      this.namespaced(key),
      JSON.stringify(value),
      "EX",
      ttlSeconds,
    );
  }

  async del(key: string): Promise<void> {
    await this.redis.del(this.namespaced(key));
  }

  /** Prevents a cache stampede when many requests miss one hot key together. */
  async getOrSet<T>(
    key: string,
    factory: () => Promise<T>,
    ttlSeconds = this.defaultTtlSeconds,
  ): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) return cached;

    const lockKey = `lock:${key}`;
    const token = randomUUID();
    const acquired = await this.redis.set(
      this.namespaced(lockKey),
      token,
      "PX",
      5_000,
      "NX",
    );
    if (acquired) {
      try {
        const secondRead = await this.get<T>(key);
        if (secondRead !== null) return secondRead;
        const fresh = await factory();
        await this.set(key, fresh, ttlSeconds);
        return fresh;
      } finally {
        await this.redis.eval(
          "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
          1,
          this.namespaced(lockKey),
          token,
        );
      }
    }

    // A short wait lets the lock holder populate the value. Always keep a
    // fallback because cache availability must not take down the API.
    await new Promise((resolve) => setTimeout(resolve, 50));
    const afterWait = await this.get<T>(key);
    return afterWait ?? factory();
  }

  hash(value: unknown): string {
    return createHash("sha256").update(JSON.stringify(value)).digest("hex");
  }

  private namespaced(key: string): string {
    return `app:${key}`;
  }
}

@Global()
@Module({
  providers: [CacheService, { provide: CACHE, useExisting: CacheService }],
  exports: [CacheService, CACHE],
})
export class CacheModule {}
