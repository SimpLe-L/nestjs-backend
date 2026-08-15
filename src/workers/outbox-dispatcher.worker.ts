import "dotenv/config";
import { Logger } from "@nestjs/common";
import { Queue } from "bullmq";
import { and, asc, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import Redis from "ioredis";
import { Pool } from "pg";
import { outboxEvents } from "../common/database/schema";
import {
  BACKGROUND_TASK_QUEUE,
  type BackgroundTaskJob,
} from "../common/queue/queue.constants";

const logger = new Logger("OutboxDispatcher");
const databaseUrl = process.env.DATABASE_URL;
const redisUrl = process.env.REDIS_URL;
if (!databaseUrl || !redisUrl)
  throw new Error("DATABASE_URL and REDIS_URL must be configured");

const database = drizzle(new Pool({ connectionString: databaseUrl }));
const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
const queue = new Queue<BackgroundTaskJob>(BACKGROUND_TASK_QUEUE, {
  connection,
});
let dispatching = false;

async function dispatchPending(): Promise<void> {
  if (dispatching) return;
  dispatching = true;
  try {
    const events = await database
      .select()
      .from(outboxEvents)
      .where(isNull(outboxEvents.publishedAt))
      .orderBy(asc(outboxEvents.createdAt))
      .limit(100);
    for (const event of events) {
      if (
        event.topic !== "background-task.created" ||
        typeof event.payload.taskId !== "string"
      ) {
        logger.error(`Unsupported outbox event ${event.id} (${event.topic})`);
        continue;
      }
      await queue.add(
        "background-task",
        { type: "background-task", payload: { taskId: event.payload.taskId } },
        { jobId: event.payload.taskId },
      );
      await database
        .update(outboxEvents)
        .set({ publishedAt: new Date(), attempts: event.attempts + 1 })
        .where(
          and(eq(outboxEvents.id, event.id), isNull(outboxEvents.publishedAt)),
        );
    }
  } finally {
    dispatching = false;
  }
}

const timer = setInterval(
  () => void dispatchPending().catch((error: unknown) => logger.error(error)),
  1_000,
);
void dispatchPending().catch((error: unknown) => logger.error(error));

async function shutdown(): Promise<void> {
  clearInterval(timer);
  await queue.close();
  await connection.quit();
  await database.$client.end();
}

process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
