import { register } from '@arizeai/phoenix-otel';
import { startTracing } from './tracing';

jest.mock('@arizeai/phoenix-otel', () => ({ register: jest.fn() }));

const registerMock = register as unknown as jest.Mock;

describe('startTracing', () => {
  beforeEach(() => {
    registerMock.mockReset();
  });

  it('stays off and registers nothing when no collector endpoint is configured', () => {
    const handle = startTracing({
      collectorEndpoint: undefined,
      projectName: 'fitness-connect',
    });

    expect(handle).toBeUndefined();
    expect(registerMock).not.toHaveBeenCalled();
  });

  it('registers a Phoenix tracer for the endpoint and project name', () => {
    registerMock.mockReturnValue({ shutdown: jest.fn() });

    startTracing({
      collectorEndpoint: 'http://localhost:6006',
      projectName: 'fitness-connect',
      batch: false,
    });

    expect(registerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'http://localhost:6006',
        projectName: 'fitness-connect',
        batch: false,
      }),
    );
  });

  it('shuts the provider down through the returned handle', async () => {
    const shutdown = jest.fn().mockResolvedValue(undefined);
    registerMock.mockReturnValue({ shutdown });

    const handle = startTracing({
      collectorEndpoint: 'http://localhost:6006',
      projectName: 'fitness-connect',
    });
    await handle?.shutdown();

    expect(shutdown).toHaveBeenCalledTimes(1);
  });
});
