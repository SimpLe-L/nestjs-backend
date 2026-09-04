import "dotenv/config";
import { Logger } from "@nestjs/common";
import amqp, {
  type Channel,
  type ChannelModel,
  type ConsumeMessage,
} from "amqplib";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Redis } from "ioredis";
import { Pool } from "pg";
import { backgroundTasks } from "../common/database/schema.js";
import {
  BACKGROUND_TASK_QUEUE,
  type BackgroundTaskJob,
} from "../common/queue/queue.constants.js";
import { publishRealtimeEvent } from "../common/realtime/realtime-events.service.js";

const logger = new Logger("BackgroundTaskWorker");
const databaseUrl = process.env.DATABASE_URL;
const redisUrl = process.env.REDIS_URL;
const rabbitUrl = process.env.RABBITMQ_URL;
const workerConcurrency = Number(process.env.WORKER_CONCURRENCY ?? 10);
if (
  !databaseUrl ||
  !redisUrl ||
  !rabbitUrl ||
  !Number.isInteger(workerConcurrency) ||
  workerConcurrency < 1
) {
  throw new Error(
    "DATABASE_URL, REDIS_URL and a positive WORKER_CONCURRENCY must be configured",
  );
}

const database = drizzle(new Pool({ connectionString: databaseUrl }));
const redisConnection = new Redis(redisUrl, { maxRetriesPerRequest: null });

let connection: ChannelModel;
let channel: Channel;
async function start(): Promise<void> {
  connection = await amqp.connect(rabbitUrl!);
  channel = await connection.createChannel();
  await channel.assertExchange("app.dlx", "direct", { durable: true });
  await channel.assertQueue(`${BACKGROUND_TASK_QUEUE}.dead`, { durable: true });
  await channel.bindQueue(
    `${BACKGROUND_TASK_QUEUE}.dead`,
    "app.dlx",
    BACKGROUND_TASK_QUEUE,
  );
  await channel.assertQueue(BACKGROUND_TASK_QUEUE, {
    durable: true,
    deadLetterExchange: "app.dlx",
    deadLetterRoutingKey: BACKGROUND_TASK_QUEUE,
  });
  await channel.prefetch(workerConcurrency);
  await channel.consume(
    BACKGROUND_TASK_QUEUE,
    async (message: ConsumeMessage | null) => {
      if (!message) return;
      const job = JSON.parse(message.content.toString()) as BackgroundTaskJob;
      try {
        if (job.type !== "background-task") {
          logger.debug(`Ignoring unsupported task type ${job.type}`);
          channel.ack(message);
          return;
        }
        const taskId = job.payload.taskId;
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
        if (!task) {
          channel.ack(message);
          return;
        }

        try {
          await publishRealtimeEvent(redisConnection, {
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
          await publishRealtimeEvent(redisConnection, {
            topic: "background-task.updated",
            aggregateId: task.id,
            organizationId: task.organizationId,
            data: completed ?? { ...task, status: "completed", result },
          });
        } catch (error) {
          const errorMessage =
            error instanceof Error ? error.message : "Unknown execution error";
          const retries = Number(
            message.properties.headers?.["x-retry-count"] ?? 0,
          );
          const canRetry = retries < 2;
          const [failed] = await database
            .update(backgroundTasks)
            .set(
              canRetry
                ? { status: "queued", error: errorMessage }
                : {
                    status: "failed",
                    error: errorMessage,
                    completedAt: new Date(),
                  },
            )
            .where(eq(backgroundTasks.id, task.id))
            .returning();
          await publishRealtimeEvent(redisConnection, {
            topic: "background-task.updated",
            aggregateId: task.id,
            organizationId: task.organizationId,
            data: failed ?? {
              ...task,
              status: canRetry ? "queued" : "failed",
              error: errorMessage,
            },
          });
          throw error;
        }
        channel.ack(message);
      } catch (error) {
        const retries = Number(
          message.properties.headers?.["x-retry-count"] ?? 0,
        );
        if (retries < 2) {
          channel.sendToQueue(BACKGROUND_TASK_QUEUE, message.content, {
            persistent: true,
            messageId: message.properties.messageId,
            headers: { "x-retry-count": retries + 1 },
          });
          channel.ack(message);
        } else {
          channel.nack(message, false, false);
          logger.error(
            `Task failed after retries`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }
    },
  );
}
void start().catch((error: unknown) => {
  logger.error(error);
  process.exitCode = 1;
});

async function shutdown(): Promise<void> {
  await channel?.close();
  await connection?.close();
  await redisConnection.quit();
  await database.$client.end();
}

process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
