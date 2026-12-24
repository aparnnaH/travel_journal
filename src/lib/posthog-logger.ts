// Dedicated PostHog log exporter (OpenTelemetry OTLP over HTTP).
// Only lines emitted through logToPostHog() leave the app: this logger is not
// attached to console or any existing logger. The logger comes from the
// LoggerProvider built here (not the global logs API), so it works regardless of
// OpenTelemetry package versions.
import { SeverityNumber } from '@opentelemetry/api-logs';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchLogRecordProcessor, LoggerProvider } from '@opentelemetry/sdk-logs';
import type { Logger } from '@opentelemetry/api-logs';
import { after } from 'next/server';

type LogLevel = 'info' | 'warn' | 'error';
type LogAttributes = Record<string, string | number | boolean>;

const SEVERITY: Record<LogLevel, SeverityNumber> = {
  info: SeverityNumber.INFO,
  warn: SeverityNumber.WARN,
  error: SeverityNumber.ERROR,
};

let loggerProvider: LoggerProvider | null = null;
let logger: Logger | null = null;
let warnedMissingConfig = false;

function getPostHogLogger(): Logger | null {
  if (logger) {
    return logger;
  }

  const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim();
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim().replace(/\/+$/, '');

  if (!token || !host) {
    if (!warnedMissingConfig && process.env.NODE_ENV !== 'production') {
      warnedMissingConfig = true;
      const missing = !token ? 'NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN' : 'NEXT_PUBLIC_POSTHOG_HOST';
      console.warn(
        `${missing} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${missing} is configured`
      );
    }
    return null;
  }

  try {
    loggerProvider = new LoggerProvider({
      resource: resourceFromAttributes({
        'service.name': 'travel-journal',
        'deployment.environment': process.env.NODE_ENV ?? 'development',
      }),
      processors: [
        new BatchLogRecordProcessor({
          exporter: new OTLPLogExporter({
            url: `${host}/i/v1/logs`,
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            timeoutMillis: 3000,
          }),
        }),
      ],
    });
    logger = loggerProvider.getLogger('travel-journal');
  } catch {
    loggerProvider = null;
    logger = null;
  }

  return logger;
}

// Emits one log line to PostHog Logs and returns immediately. Delivery is
// flushed after the response is sent (never before), and any failure is
// swallowed: logging must never fail or slow a request. Pass only non-sensitive
// attributes (no secrets, request bodies, or user-entered content).
export function logToPostHog(level: LogLevel, body: string, attributes: LogAttributes = {}) {
  try {
    const activeLogger = getPostHogLogger();

    if (!activeLogger) {
      return;
    }

    activeLogger.emit({
      body,
      severityNumber: SEVERITY[level],
      severityText: level.toUpperCase(),
      attributes,
    });

    const provider = loggerProvider;

    if (provider) {
      after(async () => {
        await provider.forceFlush().catch(() => {});
      });
    }
  } catch {
    // Logging must never break the request (after() also throws outside a request scope).
  }
}
