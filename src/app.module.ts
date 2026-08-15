import { Module } from "@nestjs/common";
import { APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import {
  ThrottlerGuard,
  ThrottlerModule,
  ThrottlerStorage,
} from "@nestjs/throttler";
import { DatabaseModule } from "./common/database/database.module";
import { JwtAuthGuard } from "./common/auth/jwt-auth.guard";
import { validateEnvironment } from "./common/env/env.validation";
import { HealthController } from "./common/http/health.controller";
import { QueueModule } from "./common/queue/queue.module";
import { RedisModule } from "./common/redis/redis.module";
import { LoggingModule } from "./common/logging/logging.module";
import { CacheModule } from "./common/cache/cache.module";
import { IdempotencyModule } from "./common/idempotency/idempotency.module";
import { OutboxModule } from "./common/outbox/outbox.module";
import { RealtimeModule } from "./common/realtime/realtime.module";
import { RedisThrottlerStorage } from "./common/rate-limit/redis-throttler.storage";
import { AuthModule } from "./modules/auth/auth.module";
import { OrganizationsModule } from "./modules/organizations/organizations.module";
import { TasksModule } from "./modules/tasks/tasks.module";
import { ExternalHttpClientModule } from "./common/http-client/http-client.module";
import { ResponseTimingInterceptor } from "./common/interceptors/response-timing.interceptor";
import { RbacModule } from "./common/rbac/rbac.module";
import { PermissionsGuard } from "./common/rbac/permissions.guard";
import { RbacFeatureModule } from "./modules/rbac/rbac.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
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
