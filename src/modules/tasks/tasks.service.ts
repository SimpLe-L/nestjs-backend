import {
  Inject,
  Injectable,
  NotFoundException,
  type MessageEvent,
} from "@nestjs/common";
import { Queue } from "bullmq";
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
import { CacheService } from "../../common/cache/cache.module";
import { DATABASE, type Database } from "../../common/database/database.module";
import { backgroundTasks, outboxEvents } from "../../common/database/schema";
import { IdempotencyService } from "../../common/idempotency/idempotency.service";
import {
  BACKGROUND_TASKS_QUEUE,
  type BackgroundTaskJob,
} from "../../common/queue/queue.constants";
import { RealtimeEventsService } from "../../common/realtime/realtime-events.service";
import type { CreateTaskDto } from "./dto/create-task.dto";

@Injectable()
export class TasksService {
  constructor(
    @Inject(DATABASE) private readonly database: Database,
    @Inject(BACKGROUND_TASKS_QUEUE)
    private readonly queue: Queue<BackgroundTaskJob>,
    private readonly idempotency: IdempotencyService,
    private readonly cache: CacheService,
    private readonly realtime: RealtimeEventsService,
  ) {}

  create(
    input: CreateTaskDto,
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

        await this.queue.add(
          "background-task",
          { type: "background-task", payload: { taskId: task.id } },
          { jobId: task.id },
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
