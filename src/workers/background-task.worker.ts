import "dotenv/config";
import { Logger } from "@nestjs/common";
import { Worker } from "bullmq";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import Redis from "ioredis";
import { Pool } from "pg";
import { backgroundTasks } from "../common/database/schema";
import {
  BACKGROUND_TASK_QUEUE,
  type BackgroundTaskJob,
} from "../common/queue/queue.constants";
import { publishRealtimeEvent } from "../common/realtime/realtime-events.service";

const logger = new Logger("BackgroundTaskWorker");
const databaseUrl = process.env.DATABASE_URL;
const redisUrl = process.env.REDIS_URL;
const workerConcurrency = Number(process.env.WORKER_CONCURRENCY ?? 10);
if (
  !databaseUrl ||
  !redisUrl ||
  !Number.isInteger(workerConcurrency) ||
  workerConcurrency < 1
) {
  throw new Error(
    "DATABASE_URL, REDIS_URL and a positive WORKER_CONCURRENCY must be configured",
  );
}

const database = drizzle(new Pool({ connectionString: databaseUrl }));
const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });

const worker = new Worker<BackgroundTaskJob>(
  BACKGROUND_TASK_QUEUE,
  async (job) => {
    if (job.data.type !== "background-task") {
      logger.debug(`Ignoring unsupported task type ${job.data.type}`);
      return;
    }
    const taskId = job.data.payload.taskId;
    if (typeof taskId !== "string")
      throw new Error("background-task requires a string payload.taskId");

    const [task] = await database
      .update(backgroundTasks)
      .set({ status: "running", startedAt: new Date() })
      .where(
        and(
          eq(backgroundTasks.id, taskId),
          eq(backgroundTasks.status, "queued"),
        ),
      )
      .returning();
    if (!task) return;

    try {
      await publishRealtimeEvent(connection, {
        topic: "background-task.updated",
        aggregateId: task.id,
        organizationId: task.organizationId,
        data: task,
      });

      // Replace this deterministic handler with domain-specific work such as
      // report export, notification delivery, file processing, or webhooks.
      const result = {
        type: task.type,
        payload: task.payload,
        processedAt: new Date().toISOString(),
      };
      const [completed] = await database
        .update(backgroundTasks)
        .set({ status: "completed", result, completedAt: new Date() })
        .where(eq(backgroundTasks.id, task.id))
        .returning();
      await publishRealtimeEvent(connection, {
        topic: "background-task.updated",
        aggregateId: task.id,
        organizationId: task.organizationId,
        data: completed ?? { ...task, status: "completed", result },
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown execution error";
      const canRetry = job.attemptsMade + 1 < (job.opts.attempts ?? 1);
      const [failed] = await database
        .update(backgroundTasks)
        .set(
          canRetry
            ? { status: "queued", error: message }
            : { status: "failed", error: message, completedAt: new Date() },
        )
        .where(eq(backgroundTasks.id, task.id))
        .returning();
      await publishRealtimeEvent(connection, {
        topic: "background-task.updated",
        aggregateId: task.id,
        organizationId: task.organizationId,
        data: failed ?? {
          ...task,
          status: canRetry ? "queued" : "failed",
          error: message,
        },
      });
      throw error;
    }
  },
  { connection, concurrency: workerConcurrency },
);

worker.on("failed", (job, error) =>
  logger.error(`Task ${job?.id ?? "unknown"} failed`, error.stack),
);

async function shutdown(): Promise<void> {
  await worker.close();
  await connection.quit();
  await database.$client.end();
}

process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
