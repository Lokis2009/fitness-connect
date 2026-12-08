import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { SpanStatusCode, trace } from '@arizeai/phoenix-otel';
import { finalize, Observable, tap } from 'rxjs';

const TRACER_NAME = 'fitness-connect-api';

interface HttpRequestLike {
  method?: string;
  path?: string;
  url?: string;
}

interface HttpResponseLike {
  statusCode?: number;
}

/**
 * Wraps each HTTP request in an OpenTelemetry span. Uses the global tracer, so
 * it is a no-op when Phoenix tracing has not been started.
 */
@Injectable()
export class HttpTracingInterceptor implements NestInterceptor {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const request = http.getRequest<HttpRequestLike>();
    const response = http.getResponse<HttpResponseLike>();
    const method = request.method ?? 'UNKNOWN';
    const path = request.path ?? request.url ?? '/';

    const tracer = trace.getTracer(TRACER_NAME);

    return tracer.startActiveSpan(`${method} ${path}`, (span) => {
      span.setAttribute('http.request.method', method);
      span.setAttribute('url.path', path);

      return next.handle().pipe(
        tap({
          complete: () => {
            if (typeof response.statusCode === 'number') {
              span.setAttribute(
                'http.response.status_code',
                response.statusCode,
              );
            }
          },
          error: (error: unknown) => {
            const statusCode =
              error instanceof HttpException ? error.getStatus() : 500;
            span.setAttribute('http.response.status_code', statusCode);
            if (error instanceof Error) {
              span.recordException(error);
            }
            span.setStatus({
              code: SpanStatusCode.ERROR,
              message: error instanceof Error ? error.message : String(error),
            });
          },
        }),
        // finalize also runs on unsubscribe, which skips complete and error.
        finalize(() => span.end()),
      );
    });
  }
}
