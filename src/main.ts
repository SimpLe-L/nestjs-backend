import { Logger, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigService } from "@nestjs/config";
import helmet from "helmet";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module";
import { HttpExceptionFilter } from "./common/filters/http-exception.filter";
import { RequestLoggingMiddleware } from "./common/logging/request-logging.middleware";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const config = app.get(ConfigService);
  app.useLogger(config.getOrThrow("LOG_LEVEL"));
  app.setGlobalPrefix("api");
  app.enableShutdownHooks();
  app.use(helmet());
  app.enableCors({ origin: false, exposedHeaders: ["x-request-id"] });
  const requestLogger = app.get(RequestLoggingMiddleware);
  app.use(requestLogger.use.bind(requestLogger));
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  const swaggerConfig = new DocumentBuilder()
    .setTitle("NestJS Backend Foundation")
    .setDescription("通用后端架构 API 文档")
    .setVersion("1.0")
    .addBearerAuth()
    .build();
  SwaggerModule.setup(
    "docs",
    app,
    SwaggerModule.createDocument(app, swaggerConfig),
  );

  const port = config.getOrThrow<number>("PORT");
  await app.listen(port);
  Logger.log(
    `HTTP server listening on http://localhost:${port}/api`,
    "Bootstrap",
  );
}

void bootstrap();
