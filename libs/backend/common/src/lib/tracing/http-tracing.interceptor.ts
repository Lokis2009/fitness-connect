import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Observable } from 'rxjs';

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
    void context;
    void next;
    throw new Error('not implemented');
  }
}
