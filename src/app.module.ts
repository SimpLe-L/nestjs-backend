import { Module } from "@nestjs/common";
import { APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import {
  ThrottlerGuard,
  ThrottlerModule,
  ThrottlerStorage,
} from "@nestjs/throttler";
import { DatabaseModule } from "./common/database/database.module.js";
import { JwtAuthGuard } from "./common/auth/jwt-auth.guard.js";
import { environmentSchema } from "./common/env/env.validation.js";
import { HealthController } from "./common/http/health.controller.js";
import { QueueModule } from "./common/queue/queue.module.js";
import { RedisModule } from "./common/redis/redis.module.js";
import { LoggingModule } from "./common/logging/logging.module.js";
import { CacheModule } from "./common/cache/cache.module.js";
import { IdempotencyModule } from "./common/idempotency/idempotency.module.js";
import { OutboxModule } from "./common/outbox/outbox.module.js";
import { RealtimeModule } from "./common/realtime/realtime.module.js";
import { RedisThrottlerStorage } from "./common/rate-limit/redis-throttler.storage.js";
import { AuthModule } from "./modules/auth/auth.module.js";
import { OrganizationsModule } from "./modules/organizations/organizations.module.js";
import { TasksModule } from "./modules/tasks/tasks.module.js";
import { ExternalHttpClientModule } from "./common/http-client/http-client.module.js";
import { ResponseTimingInterceptor } from "./common/interceptors/response-timing.interceptor.js";
import { RbacModule } from "./common/rbac/rbac.module.js";
import { PermissionsGuard } from "./common/rbac/permissions.guard.js";
import { RbacFeatureModule } from "./modules/rbac/rbac.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: environmentSchema,
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    DatabaseModule,
    RedisModule,
    QueueModule,
    LoggingModule,
    CacheModule,
    ExternalHttpClientModule,
    RbacModule,
    IdempotencyModule,
    OutboxModule,
    RealtimeModule,
    AuthModule,
    OrganizationsModule,
    TasksModule,
    RbacFeatureModule,
  ],
  controllers: [HealthController],
  providers: [
    RedisThrottlerStorage,
    { provide: ThrottlerStorage, useExisting: RedisThrottlerStorage },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseTimingInterceptor },
  ],
})
export class AppModule {}
