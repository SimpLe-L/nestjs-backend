# 通用后端架构与 NestJS 核心实践

这是模块化单体：HTTP API、后台 worker 与 outbox dispatcher 可以独立扩容，但共享一个代码库和清晰的模块边界。它适合中小型项目先快速交付，再根据真实的独立扩缩容和团队边界拆分服务。

## NestJS 12 工程基线

应用使用 NodeNext ESM（本地相对导入显式带 `.js`），Docker 基础镜像为 Node 22。`ConfigModule.forRoot()` 直接消费 Zod Standard Schema 作为 `validationSchema`；任务创建接口使用 `StandardSchemaValidationPipe`，健康检查使用 `StandardSchemaSerializerInterceptor`。所有请求契约均使用 Zod Standard Schema，类型由 schema 推导。

测试命令为 `pnpm test`（Vitest），静态检查命令为 `pnpm lint`（oxlint）。当前模板尚未包含测试文件，新增业务时应以 Vitest 的 `*.test.ts` 或 `*.spec.ts` 文件补充单元和集成测试。

```mermaid
flowchart LR
  Client["Browser / App"] --> API["NestJS API"]
  API --> PG[("PostgreSQL")]
  API --> Redis[("Redis")]
  API --> Queue["RabbitMQ"]
  Queue --> Worker["Task Worker"]
  PG --> Outbox["Outbox"]
  Outbox --> Dispatcher["Dispatcher"]
  Dispatcher --> Queue
  Worker --> Redis
  Redis --> Realtime["SSE / WebSocket"]
```

## NestJS 核心在项目中的位置

| 核心                 | 项目实现                                                               | 作用                                                     |
| -------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------- |
| Controller           | `modules/auth/auth.controller.ts`、`modules/tasks/tasks.controller.ts` | 声明路由、请求/响应协议。                                |
| Provider / Service   | `AuthService`、`TasksService`、`CacheService`                          | 放业务规则与可复用能力，Controller 不直接写 SQL。        |
| Module               | `AuthModule`、`TasksModule`、`QueueModule`                             | 定义功能边界、导入和导出 Provider。                      |
| Dependency Injection | 构造函数中的 `@Inject(DATABASE)`、`TasksService` 等                    | Nest 创建对象并提供依赖，便于替换和测试。                |
| Schema               | `registerSchema`、`loginSchema`、`createTaskSchema`                    | 运行时校验、类型推导与请求契约。                         |
| Pipe                 | 全局 `StandardSchemaValidationPipe`                                    | 使用 Zod Schema 验证和转换请求。                         |
| Guard                | `JwtAuthGuard`、`PermissionsGuard`、`ThrottlerGuard`                   | 认证、RBAC 授权，并以 Redis 限制频率。                   |
| Interceptor          | `ResponseTimingInterceptor`                                            | 为每个 HTTP 响应写入 `x-response-time-ms`。              |
| Exception Filter     | `HttpExceptionFilter`                                                  | 统一错误 JSON，避免内部错误细节泄露。                    |
| Middleware           | `RequestLoggingMiddleware`                                             | 写入/透传 request ID 并记录结构化访问日志。              |
| Auth / JWT           | `AuthModule`、`JwtAuthGuard`、`@CurrentUser()`                         | 注册、登录、Bearer Token 与当前用户注入。                |
| HTTP Client          | `ExternalHttpClient`（基于 `HttpModule`）                              | 供业务 Service 安全调用第三方 HTTP 服务，统一 timeout。  |
| Validation           | Zod Standard Schema + `StandardSchemaValidationPipe`                   | 在进入业务逻辑前校验输入。                               |
| API 文档             | `main.ts` 的 `SwaggerModule` + Scalar                                  | 自动生成 [Scalar API 文档](http://localhost:3000/docs)。 |

## 认证与授权

`POST /api/v1/auth/register` 在一个事务中创建组织和首位管理员并返回 access token；`POST /api/v1/auth/login` 使用 bcrypt 校验密码后签发 JWT。除 health、register、login 外，所有 HTTP 接口默认要求 `Authorization: Bearer <accessToken>`。`GET /api/v1/auth/me` 是最小的受保护验证接口。

JWT 负责身份认证，资源授权由 service 使用 token 内的 `organizationId` 强制过滤，不能信任 body 或 URL 中的组织 ID。RBAC Guard 在认证后查询角色权限，权限变更即时生效。

## RBAC：认证之后的授权

JWT 只回答“请求者是谁”，RBAC 回答“请求者可以做什么”。`users`、`roles`、`permissions`、`user_roles`、`role_permissions` 构成多对多模型：一个用户可以有多个角色，一个角色可以含多个权限。首次启动由 `RbacService.seedDefaults()` 初始化以下默认授权：

| 角色     | 权限                               |
| -------- | ---------------------------------- |
| `admin`  | 所有组织、任务和用户角色管理权限。 |
| `member` | 查看组织、创建和查看任务。         |
| `viewer` | 查看组织和任务。                   |

注册时 `AuthService.register()` 在创建用户的同一事务中赋予 `admin`。`@RequirePermissions()` 把权限需求写到 Controller 路由元数据，`PermissionsGuard` 在 JWT Guard 成功后查询当前用户权限并决定放行。任务的创建需要 `task:create`，读取需要 `task:read`，角色分配需要 `user:manage`。所有资源查询仍然额外带 `organizationId` 条件，RBAC 不能替代租户隔离。

通过 `GET /api/v1/rbac/me` 查看自己的角色和权限；管理员用 `POST /api/v1/rbac/users/:userId/roles` 为同一组织用户授予角色。权限存数据库而非 JWT，所以角色变更会在下一次请求立即生效。

## 高并发、索引与 Redis

API 无状态，可按需横向扩容。`DATABASE_POOL_MAX` 限制每个 API 副本的连接池；`WORKER_CONCURRENCY` 限制后台工作并发；全局 Redis 限流在多副本时仍共享计数。慢任务先持久化再排队，不能占用 HTTP 请求。

`background_tasks(organization_id, created_at)` 服务组织任务列表，`background_tasks(status, created_at)` 服务 worker 调度，`users(email)` 保证登录账号唯一，outbox 使用 `published_at IS NULL` 部分索引。索引要依真实查询用 `EXPLAIN ANALYZE` 验证，每个索引都会增加写入成本。

Redis 是加速层，不是事实来源。`CacheService.getOrSet` 为任务列表提供热点缓存与短锁防击穿，创建任务后删除对应缓存。Redis 还用于限流、RabbitMQ 与实时 Pub/Sub；用户、任务和审计事实仍存 PostgreSQL。

## 幂等、队列和数据一致性

`POST /api/v1/tasks` 支持 `Idempotency-Key`。同一用户的同 key、同请求体会返回同一个任务；相同 key 携带不同请求体会返回 `409`。幂等键写 PostgreSQL，因此 Redis 重启不会失去关键去重记录。

创建任务时，`background_tasks` 与 `outbox_events` 在同一事务内落库。提交后立即尝试 RabbitMQ 入队；若进程或 Redis 在此窗口失败，outbox dispatcher 会扫描未发布事件并补投。队列是至少一次投递，worker 用状态条件更新防重复执行，外部副作用还应使用供应商的幂等键。

## 实时通信与部署

`GET /api/v1/tasks/:taskId/events` 是 SSE，适合单向任务进度。Socket.IO WebSocket 在 `/realtime`：握手传 JWT，之后发送 `background-task.subscribe`。worker 经 Redis Pub/Sub 广播状态，多个 API 副本都能推送；客户端连接后仍应先读取 PostgreSQL 当前状态，因为 Pub/Sub 不保存历史。

`Dockerfile` 使用多阶段构建与非 root 用户，`docker-compose.yml` 编排 PostgreSQL、Redis、迁移、API、worker 与 outbox。生产环境应使用密钥管理、备份恢复演练、OpenTelemetry/metrics、错误追踪、CI 迁移检查、对象存储、RBAC、refresh token 与审计日志；不要过早拆成微服务。

## 从请求串起所有后端能力

以“已登录用户创建后台任务”为例，按这个顺序阅读代码：

```mermaid
flowchart LR
  client["Client"] --> request["POST /v1/tasks\nJWT + Idempotency-Key"]
  request --> pipeline["Middleware\nRate Limit Guard\nJWT Guard\nRBAC Guard\nValidation Pipe"]
  pipeline --> controller["TasksController"]
  controller --> service["TasksService"]
  service --> transaction["PostgreSQL transaction\nTask + Outbox + Idempotency Key"]
  service --> queue["RabbitMQ queue"]
  transaction --> dispatcher["Outbox dispatcher\nRetry failed delivery"]
  dispatcher --> queue
  queue --> worker["Background task worker"]
  worker --> status["PostgreSQL status update"]
  worker --> events["Redis Pub/Sub event"]
  events --> realtime["SSE or WebSocket"]
  realtime --> client
```

| 你要掌握的知识点 | 先看代码                                                                             | 再追踪到                                                                 |
| ---------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| 高并发与连接池   | `common/database/database.module.ts`、`common/rate-limit/redis-throttler.storage.ts` | `WORKER_CONCURRENCY`、`QueueModule`、Docker 的 API/worker 分离。         |
| 幂等             | `common/idempotency/idempotency.service.ts`                                          | `TasksService.create()` 的 `Idempotency-Key`、数据库唯一索引。           |
| 索引与迁移       | `common/database/schema.ts`                                                          | `drizzle/*.sql`、任务列表 SQL、`EXPLAIN ANALYZE`。                       |
| Redis 缓存       | `common/cache/cache.module.ts`                                                       | `TasksService.list()` 缓存读与 `create()` 失效。                         |
| RabbitMQ         | `common/queue/queue.module.ts`                                                       | `TasksService.create()` 入队、`workers/background-task.worker.ts` 消费。 |
| 数据一致性       | `TasksService.create()`                                                              | 同一事务写 task/outbox；`outbox-dispatcher.worker.ts` 补投。             |
| SSE / WebSocket  | `TasksService.stream()`、`common/realtime/tasks.gateway.ts`                          | worker 发布 Redis 事件、客户端订阅。                                     |
| Docker 部署      | `Dockerfile`、`docker-compose.yml`                                                   | migrate -> API/worker/outbox 的启动依赖和健康检查。                      |
| 注册登录与 JWT   | `modules/auth/`、`common/auth/jwt-auth.guard.ts`                                     | `@CurrentUser()` 将 JWT payload 注入业务层。                             |
| RBAC 权限        | `common/rbac/`、`modules/rbac/`                                                      | `@RequirePermissions()` -> `PermissionsGuard` -> 角色权限关联表。        |

阅读顺序建议：先通过 Swagger 注册和登录，再创建一个任务；然后按上表从 Controller 进入 Service，分别打开数据库 schema、queue worker 和实时网关。这样同一个功能会把 HTTP、认证、授权、事务、异步任务和推送全部串起来。
