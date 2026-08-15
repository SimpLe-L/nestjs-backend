import { Global, Module } from "@nestjs/common";
import { AuthModule } from "../../modules/auth/auth.module";
import { RealtimeEventsService } from "./realtime-events.service";
import { TasksGateway } from "./tasks.gateway";

@Global()
@Module({
  imports: [AuthModule],
  providers: [RealtimeEventsService, TasksGateway],
  exports: [RealtimeEventsService],
})
export class RealtimeModule {}
