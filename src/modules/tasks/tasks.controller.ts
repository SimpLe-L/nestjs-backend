import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Sse,
  type MessageEvent,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Observable } from "rxjs";
import { CurrentUser } from "../../common/auth/current-user.decorator";
import type { AuthenticatedUser } from "../../common/auth/auth.types";
import { PERMISSIONS } from "../../common/rbac/permissions";
import { RequirePermissions } from "../../common/rbac/require-permissions.decorator";
import { CreateTaskDto } from "./dto/create-task.dto";
import { TasksService } from "./tasks.service";

@ApiTags("Tasks")
@ApiBearerAuth()
@Controller("v1/tasks")
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Post()
  @RequirePermissions(PERMISSIONS.TASK_CREATE)
  @ApiOperation({ summary: "Create an asynchronous background task" })
  create(
    @Body() input: CreateTaskDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    return this.tasksService.create(
      input,
      user.organizationId,
      user.sub,
      idempotencyKey,
    );
  }

  @Get()
  @RequirePermissions(PERMISSIONS.TASK_READ)
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.tasksService.list(user.organizationId);
  }

  @Get(":taskId")
  @RequirePermissions(PERMISSIONS.TASK_READ)
  findById(
    @Param("taskId") taskId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tasksService.findById(taskId, user.organizationId);
  }

  @Sse(":taskId/events")
  @RequirePermissions(PERMISSIONS.TASK_READ)
  stream(
    @Param("taskId") taskId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Observable<MessageEvent> {
    return this.tasksService.stream(taskId, user.organizationId);
  }
}
