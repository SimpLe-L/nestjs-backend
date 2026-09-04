import { Inject, Injectable } from "@nestjs/common";
import type { ThrottlerStorage } from "@nestjs/throttler";
import type { Redis } from "ioredis";
import { REDIS } from "../redis/redis.module.js";

@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    _throttlerName: string,
  ): Promise<{
    totalHits: number;
    timeToExpire: number;
    isBlocked: boolean;
    timeToBlockExpire: number;
  }> {
    void _throttlerName;
    const result = (await this.redis.eval(
      `local blocked = redis.call('get', KEYS[2])
       if blocked then
         return { redis.call('get', KEYS[1]) or 0, redis.call('pttl', KEYS[1]), 1, redis.call('pttl', KEYS[2]) }
       end
       local hits = redis.call('incr', KEYS[1])
       if hits == 1 then redis.call('pexpire', KEYS[1], ARGV[1]) end
       if hits > tonumber(ARGV[2]) then redis.call('set', KEYS[2], '1', 'PX', ARGV[3]) end
       return { hits, redis.call('pttl', KEYS[1]), hits > tonumber(ARGV[2]) and 1 or 0, redis.call('pttl', KEYS[2]) }`,
      2,
      `app:throttle:${key}`,
      `app:throttle:block:${key}`,
      ttl,
      limit,
      blockDuration,
    )) as [number, number, number, number];
    return {
      totalHits: Number(result[0]),
      timeToExpire: Math.max(0, Number(result[1])),
      isBlocked: Number(result[2]) === 1,
      timeToBlockExpire: Math.max(0, Number(result[3])),
    };
  }
}
