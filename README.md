# NestJS 通用后端基础架构

一个不绑定具体业务的 NestJS + PostgreSQL + Redis + BullMQ 起点。示例领域是通用后台任务；实际项目可用订单、文件导入、通知、报表等领域模块替换 `src/modules/tasks/`。

包含 JWT 鉴权、分布式限流、缓存、幂等、事务 outbox、队列、SSE、WebSocket、Swagger、HTTP Client、Docker 与数据库迁移。

```bash
cp .env.example .env
# 将 JWT_SECRET 改为至少 32 位的随机值
docker compose up --build
```

- API 健康检查：[http://localhost:3000/api/health](http://localhost:3000/api/health)
- Swagger UI：[http://localhost:3000/docs](http://localhost:3000/docs)

详细设计见 [ARCHITECTURE.md](ARCHITECTURE.md)，调用示例见 [API_DEVELOPMENT.md](API_DEVELOPMENT.md)。
