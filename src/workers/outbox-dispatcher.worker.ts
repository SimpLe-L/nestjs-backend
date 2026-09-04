import "dotenv/config";
import { Logger } from "@nestjs/common";
import amqp, { type ChannelModel, type ConfirmChannel } from "amqplib";
import { and, asc, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { outboxEvents } from "../common/database/schema.js";
import { BACKGROUND_TASK_QUEUE } from "../common/queue/queue.constants.js";

const logger = new Logger("OutboxDispatcher");
const databaseUrl = process.env.DATABASE_URL;
const rabbitUrl = process.env.RABBITMQ_URL;
if (!databaseUrl || !rabbitUrl)
  throw new Error("DATABASE_URL and RABBITMQ_URL must be configured");

const database = drizzle(new Pool({ connectionString: databaseUrl }));
let connection: ChannelModel;
let queue: ConfirmChannel;
let timer: NodeJS.Timeout;
async function start(): Promise<void> {
  connection = await amqp.connect(rabbitUrl!);
  queue = await connection.createConfirmChannel();
  await queue.assertExchange("app.dlx", "direct", { durable: true });
  await queue.assertQueue(`${BACKGROUND_TASK_QUEUE}.dead`, { durable: true });
  await queue.bindQueue(
    `${BACKGROUND_TASK_QUEUE}.dead`,
    "app.dlx",
    BACKGROUND_TASK_QUEUE,
  );
  await queue.assertQueue(BACKGROUND_TASK_QUEUE, {
    durable: true,
    deadLetterExchange: "app.dlx",
    deadLetterRoutingKey: BACKGROUND_TASK_QUEUE,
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
        queue.sendToQueue(
          BACKGROUND_TASK_QUEUE,
          Buffer.from(
            JSON.stringify({
              type: "background-task",
              payload: { taskId: event.payload.taskId },
            }),
          ),
          {
            persistent: true,
            messageId: event.payload.taskId,
            contentType: "application/json",
          },
        );
        await queue.waitForConfirms();
        await database
          .update(outboxEvents)
          .set({ publishedAt: new Date(), attempts: event.attempts + 1 })
          .where(
            and(
              eq(outboxEvents.id, event.id),
              isNull(outboxEvents.publishedAt),
            ),
          );
      }
    } finally {
      dispatching = false;
    }
  }

  timer = setInterval(
    () => void dispatchPending().catch((error: unknown) => logger.error(error)),
    1_000,
  );
  void dispatchPending().catch((error: unknown) => logger.error(error));
}
void start().catch((error: unknown) => {
  logger.error(error);
  process.exitCode = 1;
});

async function shutdown(): Promise<void> {
  clearInterval(timer);
  await queue?.close();
  await connection?.close();
  await database.$client.end();
}

process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
