import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { Observable } from "rxjs";
import { finalize } from "rxjs/operators";

@Injectable()
export class ResponseTimingInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const response = context
      .switchToHttp()
      .getResponse<{ setHeader(name: string, value: string): void }>();
    const startedAt = performance.now();
    return next
      .handle()
      .pipe(
        finalize(() =>
          response.setHeader(
            "x-response-time-ms",
            String(Math.round(performance.now() - startedAt)),
          ),
        ),
      );
  }
}
