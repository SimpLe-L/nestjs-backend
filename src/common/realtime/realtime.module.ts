import { Global, Module } from "@nestjs/common";
import { AuthModule } from "../../modules/auth/auth.module.js";
import { RealtimeEventsService } from "./realtime-events.service.js";
import { TasksGateway } from "./tasks.gateway.js";

@Global()
@Module({
  imports: [AuthModule],
  providers: [RealtimeEventsService, TasksGateway],
  exports: [RealtimeEventsService],
})
export class RealtimeModule {}
