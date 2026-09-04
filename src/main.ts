import { Logger, StandardSchemaValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigService } from "@nestjs/config";
import helmet from "helmet";
import type { NextFunction, Request, Response } from "express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { apiReference } from "@scalar/nestjs-api-reference";
import { AppModule } from "./app.module.js";
import { HttpExceptionFilter } from "./common/filters/http-exception.filter.js";
import { RequestLoggingMiddleware } from "./common/logging/request-logging.middleware.js";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    return503OnClosing: true,
    routeConflictPolicy: { duplicate: "error", shadow: "warn" },
    routeResolutionStrategy: "specificity",
  });
  const config = app.get(ConfigService);
  app.useLogger(config.getOrThrow("LOG_LEVEL"));
  app.setGlobalPrefix("api");
  app.enableShutdownHooks();
  // Scalar renders its interactive shell with inline/module scripts. Keep the
  // strict Helmet CSP for the API while exempting only the documentation UI.
  const secureHeaders = helmet();
  app.use((request: Request, response: Response, next: NextFunction) => {
    if (request.path === "/docs" || request.path.startsWith("/docs/")) {
      next();
      return;
    }
    secureHeaders(request, response, next);
  });
  app.enableCors({ origin: false, exposedHeaders: ["x-request-id"] });
  const requestLogger = app.get(RequestLoggingMiddleware);
  app.use(requestLogger.use.bind(requestLogger));
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useGlobalFilters(new HttpExceptionFilter());
  const swaggerConfig = new DocumentBuilder()
    .setTitle("NestJS Backend Foundation")
    .setDescription("通用后端架构 API 文档")
    .setVersion("1.0")
    .addBearerAuth()
    .build();
  const openApiDocument = SwaggerModule.createDocument(app, swaggerConfig);
  app.use(
    "/docs",
    apiReference({
      theme: "purple",
      hideDownloadButton: false,
      spec: { content: openApiDocument },
    }),
  );

  const port = config.getOrThrow<number>("PORT");
  await app.listen(port);
  Logger.log(
    `HTTP server listening on http://localhost:${port}/api`,
    "Bootstrap",
  );
}

void bootstrap();
