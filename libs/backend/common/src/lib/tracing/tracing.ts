import { register } from '@arizeai/phoenix-otel';

/** Settings for the OpenTelemetry tracer that exports spans to Arize Phoenix. */
export interface TracingConfig {
  /** Phoenix collector URL. Tracing stays off when this is not set. */
  collectorEndpoint: string | undefined;
  projectName: string;
  /** Use batch span processing (defaults to true). Set false in dev for immediate export. */
  batch?: boolean;
}

/** Handle to a running tracer. Shut it down when the process stops. */
export interface TracingHandle {
  shutdown(): Promise<void>;
}

/**
 * Starts exporting spans to Phoenix. Returns `undefined` and registers nothing
 * when no collector endpoint is configured.
 */
export function startTracing(config: TracingConfig): TracingHandle | undefined {
  if (!config.collectorEndpoint) {
    return undefined;
  }

  const provider = register({
    projectName: config.projectName,
    url: config.collectorEndpoint,
    batch: config.batch,
  });

  return { shutdown: () => provider.shutdown() };
}
