import {
  Inject,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { Subject, type Observable } from "rxjs";
import type { Redis } from "ioredis";
import { REDIS } from "../redis/redis.module.js";

export interface RealtimeEvent {
  topic: string;
  aggregateId: string;
  organizationId: string;
  data: Record<string, unknown>;
}

export const REALTIME_CHANNEL = "app:realtime";

@Injectable()
export class RealtimeEventsService implements OnModuleInit, OnModuleDestroy {
  private readonly subject = new Subject<RealtimeEvent>();
  private readonly subscriber: Redis;
  private readonly publisher: Redis;

  constructor(@Inject(REDIS) redis: Redis) {
    this.subscriber = redis.duplicate();
    this.publisher = redis.duplicate();
  }

  get events$(): Observable<RealtimeEvent> {
    return this.subject.asObservable();
  }

  async onModuleInit(): Promise<void> {
    await this.subscriber.subscribe(REALTIME_CHANNEL);
    this.subscriber.on("message", (_channel, message) => {
      try {
        this.subject.next(JSON.parse(message) as RealtimeEvent);
      } catch {
        // Ignore malformed events; durable state remains in PostgreSQL.
      }
    });
  }

  async publish(event: RealtimeEvent): Promise<void> {
    await this.publisher.publish(REALTIME_CHANNEL, JSON.stringify(event));
  }

  async onModuleDestroy(): Promise<void> {
    this.subject.complete();
    await this.subscriber.quit();
    await this.publisher.quit();
  }
}

export function publishRealtimeEvent(
  redis: Redis,
  event: RealtimeEvent,
): Promise<number> {
  return redis.publish(REALTIME_CHANNEL, JSON.stringify(event));
}
