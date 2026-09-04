import {
  Global,
  Injectable,
  Module,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import amqp, {
  type ChannelModel,
  type ConfirmChannel,
  type ConsumeMessage,
} from "amqplib";
import {
  BACKGROUND_TASK_QUEUE,
  type BackgroundTaskJob,
} from "./queue.constants.js";

@Injectable()
export class RabbitMqService implements OnModuleInit, OnModuleDestroy {
  private connection?: ChannelModel;
  private channel?: ConfirmChannel;
  constructor(private readonly config: ConfigService) {}
  async onModuleInit(): Promise<void> {
    this.connection = await amqp.connect(
      this.config.getOrThrow<string>("RABBITMQ_URL"),
    );
    this.channel = await this.connection.createConfirmChannel();
    await this.channel.assertExchange("app.dlx", "direct", { durable: true });
    await this.channel.assertQueue(`${BACKGROUND_TASK_QUEUE}.dead`, {
      durable: true,
    });
    await this.channel.bindQueue(
      `${BACKGROUND_TASK_QUEUE}.dead`,
      "app.dlx",
      BACKGROUND_TASK_QUEUE,
    );
    await this.channel.assertQueue(BACKGROUND_TASK_QUEUE, {
      durable: true,
      deadLetterExchange: "app.dlx",
      deadLetterRoutingKey: BACKGROUND_TASK_QUEUE,
    });
  }
  async publish(job: BackgroundTaskJob, messageId: string): Promise<void> {
    if (!this.channel) throw new Error("RabbitMQ channel is not ready");
    this.channel.sendToQueue(
      BACKGROUND_TASK_QUEUE,
      Buffer.from(JSON.stringify(job)),
      {
        persistent: true,
        messageId,
        contentType: "application/json",
        headers: { "x-retry-count": 0 },
      },
    );
    await this.channel.waitForConfirms();
  }
  async consume(
    handler: (job: BackgroundTaskJob, message: ConsumeMessage) => Promise<void>,
    concurrency: number,
  ): Promise<void> {
    if (!this.channel) throw new Error("RabbitMQ channel is not ready");
    await this.channel.prefetch(concurrency);
    await this.channel.consume(BACKGROUND_TASK_QUEUE, async (message) => {
      if (!message) return;
      try {
        await handler(
          JSON.parse(message.content.toString()) as BackgroundTaskJob,
          message,
        );
        this.channel?.ack(message);
      } catch {
        const retries = Number(
          message.properties.headers?.["x-retry-count"] ?? 0,
        );
        if (retries < 2) {
          this.channel?.sendToQueue(BACKGROUND_TASK_QUEUE, message.content, {
            persistent: true,
            messageId: message.properties.messageId,
            headers: { "x-retry-count": retries + 1 },
          });
          this.channel?.ack(message);
        } else this.channel?.nack(message, false, false);
      }
    });
  }
  async onModuleDestroy(): Promise<void> {
    await this.channel?.close();
    await this.connection?.close();
  }
}

@Global()
@Module({ providers: [RabbitMqService], exports: [RabbitMqService] })
export class QueueModule {}
