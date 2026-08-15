import { Global, Module } from "@nestjs/common";
import { Queue } from "bullmq";
import type Redis from "ioredis";
import { REDIS } from "../redis/redis.module";
import {
  BACKGROUND_TASK_QUEUE,
  BACKGROUND_TASKS_QUEUE,
  type BackgroundTaskJob,
} from "./queue.constants";

@Global()
@Module({
  providers: [
    {
      provide: BACKGROUND_TASKS_QUEUE,
      inject: [REDIS],
      useFactory: (redis: Redis): Queue<BackgroundTaskJob> =>
        new Queue<BackgroundTaskJob>(BACKGROUND_TASK_QUEUE, {
          connection: redis.duplicate(),
          defaultJobOptions: {
            attempts: 3,
            backoff: { type: "exponential", delay: 1000 },
            removeOnComplete: { age: 24 * 60 * 60, count: 1000 },
            removeOnFail: { age: 7 * 24 * 60 * 60, count: 1000 },
          },
        }),
    },
  ],
  exports: [BACKGROUND_TASKS_QUEUE],
})
export class QueueModule {}
