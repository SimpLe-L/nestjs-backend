import {
  Inject,
  Injectable,
  NotFoundException,
  type MessageEvent,
} from "@nestjs/common";
import { and, desc, eq } from "drizzle-orm";
import {
  concat,
  defer,
  filter,
  map,
  of,
  switchMap,
  takeWhile,
  type Observable,
} from "rxjs";
import { CacheService } from "../../common/cache/cache.module.js";
import {
  DATABASE,
  type Database,
} from "../../common/database/database.module.js";
import { backgroundTasks, outboxEvents } from "../../common/database/schema.js";
import { IdempotencyService } from "../../common/idempotency/idempotency.service.js";
import { RabbitMqService } from "../../common/queue/queue.module.js";
import { RealtimeEventsService } from "../../common/realtime/realtime-events.service.js";
import type { CreateTaskInput } from "./schemas/create-task.schema.js";

@Injectable()
export class TasksService {
  constructor(
    @Inject(DATABASE) private readonly database: Database,
    private readonly queue: RabbitMqService,
    private readonly idempotency: IdempotencyService,
    private readonly cache: CacheService,
    private readonly realtime: RealtimeEventsService,
  ) {}

  create(
    input: CreateTaskInput,
    organizationId: string,
    userId: string,
    idempotencyKey?: string,
  ) {
    return this.idempotency.execute({
      scope: `user:${userId}:background-task`,
      key: idempotencyKey,
      requestHash: this.cache.hash(input),
      work: async () => {
        const { task, outboxEventId } = await this.database.transaction(
          async (transaction) => {
            const [created] = await transaction
              .insert(backgroundTasks)
              .values({
                organizationId,
                createdByUserId: userId,
                type: input.type,
                payload: input.payload ?? {},
              })
              .returning();
            const [event] = await transaction
              .insert(outboxEvents)
              .values({
                topic: "background-task.created",
                payload: { taskId: created.id },
              })
              .returning({ id: outboxEvents.id });
            return { task: created, outboxEventId: event.id };
          },
        );

        await this.queue.publish(
          { type: "background-task", payload: { taskId: task.id } },
          task.id,
        );
        await this.database
          .update(outboxEvents)
          .set({ publishedAt: new Date() })
          .where(eq(outboxEvents.id, outboxEventId));
        await this.cache.del(`background-tasks:organization:${organizationId}`);
        return task;
      },
    });
  }

  list(organizationId: string) {
    return this.cache.getOrSet(
      `background-tasks:organization:${organizationId}`,
      () =>
        this.database
          .select()
          .from(backgroundTasks)
          .where(eq(backgroundTasks.organizationId, organizationId))
          .orderBy(desc(backgroundTasks.createdAt)),
      30,
    );
  }

  async findById(taskId: string, organizationId: string) {
    const [task] = await this.database
      .select()
      .from(backgroundTasks)
      .where(
        and(
          eq(backgroundTasks.id, taskId),
          eq(backgroundTasks.organizationId, organizationId),
        ),
      );
    if (!task) throw new NotFoundException(`Task ${taskId} was not found`);
    return task;
  }

  stream(taskId: string, organizationId: string): Observable<MessageEvent> {
    return defer(() => this.findById(taskId, organizationId)).pipe(
      switchMap((initial) => {
        const first = of({ type: "background-task", data: initial });
        if (initial.status === "completed" || initial.status === "failed")
          return first;
        return concat(
          first,
          this.realtime.events$.pipe(
            filter(
              (event) =>
                event.topic === "background-task.updated" &&
                event.aggregateId === taskId,
            ),
            map((event) => ({ type: "background-task", data: event.data })),
            takeWhile(
              (event) =>
                event.data.status !== "completed" &&
                event.data.status !== "failed",
              true,
            ),
          ),
        );
      }),
    );
  }
}
