import { CallHandler, ExecutionContext, HttpException } from '@nestjs/common';
import { SpanStatusCode, trace } from '@arizeai/phoenix-otel';
import { lastValueFrom, NEVER, of, throwError } from 'rxjs';
import { HttpTracingInterceptor } from './http-tracing.interceptor';

function createSpanMock() {
  return {
    setAttribute: jest.fn(),
    setStatus: jest.fn(),
    recordException: jest.fn(),
    end: jest.fn(),
  };
}

function createHttpContext(
  method: string,
  path: string,
  statusCode = 200,
): ExecutionContext {
  return {
    getType: () => 'http',
    switchToHttp: () => ({
      getRequest: () => ({ method, path, url: path }),
      getResponse: () => ({ statusCode }),
    }),
  } as unknown as ExecutionContext;
}

describe('HttpTracingInterceptor', () => {
  const interceptor = new HttpTracingInterceptor();
  let span: ReturnType<typeof createSpanMock>;
  let startActiveSpan: jest.Mock;
  let getTracerSpy: jest.SpyInstance;

  beforeEach(() => {
    span = createSpanMock();
    startActiveSpan = jest.fn(
      (_name: string, fn: (activeSpan: typeof span) => unknown) => fn(span),
    );
    getTracerSpy = jest
      .spyOn(trace, 'getTracer')
      .mockReturnValue({ startActiveSpan } as unknown as ReturnType<
        typeof trace.getTracer
      >);
  });

  afterEach(() => {
    getTracerSpy.mockRestore();
  });

  it('passes through non-HTTP contexts without starting a span', async () => {
    const context = { getType: () => 'rpc' } as unknown as ExecutionContext;
    const next: CallHandler = { handle: () => of('ok') };

    const result = await lastValueFrom(interceptor.intercept(context, next));

    expect(result).toBe('ok');
    expect(startActiveSpan).not.toHaveBeenCalled();
  });

  it('traces a successful HTTP request and records status code', async () => {
    const context = createHttpContext('GET', '/v1/health', 200);
    const next: CallHandler = { handle: () => of({ status: 'ok' }) };

    const result = await lastValueFrom(interceptor.intercept(context, next));

    expect(result).toEqual({ status: 'ok' });
    expect(startActiveSpan).toHaveBeenCalledWith(
      'GET /v1/health',
      expect.any(Function),
    );
    expect(span.setAttribute).toHaveBeenCalledWith('http.request.method', 'GET');
    expect(span.setAttribute).toHaveBeenCalledWith('url.path', '/v1/health');
    expect(span.setAttribute).toHaveBeenCalledWith(
      'http.response.status_code',
      200,
    );
    expect(span.setStatus).not.toHaveBeenCalled();
    expect(span.end).toHaveBeenCalledTimes(1);
  });

  it('records HttpException details and status code on error', async () => {
    const context = createHttpContext('POST', '/v1/bookings', 200);
    const error = new HttpException('conflict', 409);
    const next: CallHandler = { handle: () => throwError(() => error) };

    await expect(
      lastValueFrom(interceptor.intercept(context, next)),
    ).rejects.toBe(error);

    expect(span.recordException).toHaveBeenCalledWith(error);
    expect(span.setStatus).toHaveBeenCalledWith({
      code: SpanStatusCode.ERROR,
      message: 'conflict',
    });
    expect(span.setAttribute).toHaveBeenCalledWith(
      'http.response.status_code',
      409,
    );
    expect(span.end).toHaveBeenCalledTimes(1);
  });

  it('ends the span when the caller unsubscribes before the response completes', () => {
    const context = createHttpContext('GET', '/v1/stream', 200);
    const next: CallHandler = { handle: () => NEVER };

    const subscription = interceptor
      .intercept(context, next)
      .subscribe();
    subscription.unsubscribe();

    expect(span.end).toHaveBeenCalledTimes(1);
  });

  it('records unexpected errors with status code 500', async () => {
    const context = createHttpContext('GET', '/v1/fail', 200);
    const error = new Error('boom');
    const next: CallHandler = { handle: () => throwError(() => error) };

    await expect(
      lastValueFrom(interceptor.intercept(context, next)),
    ).rejects.toBe(error);

    expect(span.recordException).toHaveBeenCalledWith(error);
    expect(span.setStatus).toHaveBeenCalledWith({
      code: SpanStatusCode.ERROR,
      message: 'boom',
    });
    expect(span.setAttribute).toHaveBeenCalledWith(
      'http.response.status_code',
      500,
    );
    expect(span.end).toHaveBeenCalledTimes(1);
  });
});
