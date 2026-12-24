// Server-side PostHog helper for App Router route handlers.
// Route handlers are short-lived, so the client sends immediately and each
// capture is flushed with errors swallowed: analytics must never fail a request.
import { PostHog } from 'posthog-node';

let posthogClient: PostHog | null = null;
let warnedMissingConfig = false;

export function getPostHogClient(): PostHog | null {
  const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim();

  if (!token) {
    if (!warnedMissingConfig && process.env.NODE_ENV !== 'production') {
      warnedMissingConfig = true;
      console.warn(
        'NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN is configured'
      );
    }
    return null;
  }

  if (!posthogClient) {
    posthogClient = new PostHog(token, {
      host: process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || undefined,
      flushAt: 1,
      flushInterval: 0,
      requestTimeout: 2000,
      fetchRetryCount: 0,
      enableExceptionAutocapture: true,
      // AI Observability: false captures prompt/completion content on $ai_generation events.
      // Set to true to omit $ai_input and $ai_output_choices (see captureAiGeneration below).
      privacyMode: false,
    });
  }

  return posthogClient;
}

// Captures an event for an authenticated user. The session id comes from the
// X-POSTHOG-SESSION-ID header that posthog-js adds to same-origin requests, so
// server events line up with the user's browser session.
export async function captureServerEvent(
  request: Request,
  distinctId: string,
  event: string,
  properties: Record<string, unknown> = {}
) {
  try {
    const posthog = getPostHogClient();

    if (!posthog) {
      return;
    }

    const sessionId = request.headers.get('x-posthog-session-id');

    posthog.capture({
      distinctId,
      event,
      properties: sessionId ? { ...properties, $session_id: sessionId } : properties,
    });

    await posthog.flush().catch(() => {});
  } catch {
    // Analytics must never break the request.
  }
}

type AiMessage = { role: 'system' | 'user' | 'assistant'; content: string };

// $ai_session_id only accepts letters, numbers and - _ ~ . @ ( ) ! ' : |
const AI_SESSION_ID_PATTERN = /^[A-Za-z0-9\-_~.@()!':|]+$/;

// Starts a new trace id. Use one per user turn and share it across every model
// call in that turn so the generations group into a single trace.
export const createAiTraceId = () => crypto.randomUUID();

// Manually captures one $ai_generation for a raw fetch call to the OpenAI
// Responses API (the app has no vendor SDK, so no PostHog wrapper applies).
// Sessions use the browser's PostHog session id (X-POSTHOG-SESSION-ID header).
// Never throws and is bounded by the client's 2s request timeout.
export async function captureAiGeneration(
  request: Request,
  params: {
    distinctId: string;
    traceId: string;
    spanName: string;
    model: string;
    input: AiMessage[];
    output: string | null;
    inputTokens?: number;
    outputTokens?: number;
    latencySeconds: number;
    httpStatus?: number;
    error?: string;
  }
) {
  try {
    const posthog = getPostHogClient();

    if (!posthog) {
      return;
    }

    const headerSessionId = request.headers.get('x-posthog-session-id');
    const sessionId = headerSessionId && AI_SESSION_ID_PATTERN.test(headerSessionId) ? headerSessionId : null;
    const includeContent = !posthog.privacyMode;

    await posthog
      .captureAiImmediate({
        distinctId: params.distinctId,
        event: '$ai_generation',
        properties: {
          $ai_trace_id: params.traceId,
          $ai_session_id: sessionId,
          $ai_span_name: params.spanName,
          $ai_model: params.model,
          $ai_provider: 'openai',
          $ai_base_url: 'https://api.openai.com/v1',
          $ai_request_url: 'https://api.openai.com/v1/responses',
          ...(includeContent ? { $ai_input: params.input } : {}),
          ...(includeContent && params.output ? { $ai_output_choices: [{ role: 'assistant', content: params.output }] } : {}),
          $ai_input_tokens: params.inputTokens,
          $ai_output_tokens: params.outputTokens,
          $ai_latency: params.latencySeconds,
          $ai_http_status: params.httpStatus,
          $ai_is_error: Boolean(params.error),
          ...(params.error ? { $ai_error: params.error } : {}),
          ...(sessionId ? { $session_id: sessionId } : {}),
        },
      })
      .catch(() => {});
  } catch {
    // Analytics must never break the request.
  }
}
