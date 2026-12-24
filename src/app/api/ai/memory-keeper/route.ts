// Server route for AI-assisted Memory Keeper prompts.
// The journal UI can use deterministic local templates, while this route adds
// optional OpenAI generation when configured.
import { NextRequest, NextResponse } from 'next/server';
import {
  buildMemoryKeeperPromptInput,
  createMemoryKeeperTemplate,
  isMemoryKeeperCreativeAction,
  type MemoryKeeperTripContext,
} from '@/services/memoryKeeperService';
import { checkApiRateLimit, clampText, isApiError, readJsonBody } from '@/lib/server/apiSafety';
import { getAuthenticatedRouteContext, isRouteError } from '@/lib/server/auth';
import { captureAiGeneration, captureServerEvent, createAiTraceId } from '@/lib/posthog-server';

type OpenAIResponseContentItem = {
  type?: string;
  text?: string;
};

type OpenAIResponseOutputItem = {
  type?: string;
  role?: string;
  content?: OpenAIResponseContentItem[];
};

type OpenAIResponsePayload = {
  output_text?: string;
  output?: OpenAIResponseOutputItem[];
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
};

type MemoryKeeperRequestPayload = {
  action?: string;
  context?: MemoryKeeperTripContext;
  selectedText?: string;
};

export const runtime = 'nodejs';

// Removes common model wrapper phrases so UI receives clean prose.
const stripResponseWrapper = (value: string) =>
  value
    .replace(/^```(?:text|markdown)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .replace(/^here is .+?:\s*/i, '')
    .trim();

// Supports the Responses API output shape by collecting text parts.
const extractOutputText = (payload: OpenAIResponsePayload) => {
  if (payload.output_text && payload.output_text.trim()) {
    return payload.output_text.trim();
  }

  const assistantMessage = payload.output?.find((item) => item.type === 'message' && item.role === 'assistant');
  const textParts =
    assistantMessage?.content
      ?.filter((item) => item.type === 'output_text' && typeof item.text === 'string')
      .map((item) => String(item.text).trim())
      .filter(Boolean) ?? [];

  return textParts.join('\n').trim();
};

// Validates that the request includes enough trip context to generate useful output.
const hasTripContext = (context: MemoryKeeperTripContext | undefined): context is MemoryKeeperTripContext =>
  Boolean(context && typeof context.tripName === 'string');

// Calls OpenAI for one memory-focused response.
const callOpenAIText = async (params: {
  request: NextRequest;
  distinctId: string;
  traceId: string;
  action: string;
  apiKey: string;
  model: string;
  userPrompt: string;
}) => {
  const developerPrompt =
    'You are Memory Keeper, a gentle travel companion inside a scrapbook-style travel journal. Only help with creative writing tasks: grammar, rewriting, captions, expanding notes, reflective prompts, journal entries, and memory summaries. Do not answer app help, setup, navigation, account, or how-to questions. Use the trip context, preserve facts, keep the tone warm and nostalgic, and return plain text only. For trip summaries, write a concise 3 to 5 line recap with themes and highlights; do not dump the raw itinerary, repeat day headers, or include app-building instructions.';
  const startedAt = Date.now();
  const generation = {
    distinctId: params.distinctId,
    traceId: params.traceId,
    spanName: `memory_keeper_${params.action}`,
    model: params.model,
    input: [
      { role: 'system' as const, content: developerPrompt },
      { role: 'user' as const, content: params.userPrompt },
    ],
  };
  let response: Response;

  try {
    response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify({
        model: params.model,
        input: [
          {
            role: 'developer',
            content: developerPrompt,
          },
          {
            role: 'user',
            content: params.userPrompt,
          },
        ],
      }),
    });
  } catch (error) {
    await captureAiGeneration(params.request, {
      ...generation,
      output: null,
      latencySeconds: (Date.now() - startedAt) / 1000,
      error: error instanceof Error ? error.name : 'fetch_failed',
    });
    throw error;
  }

  if (!response.ok) {
    await captureAiGeneration(params.request, {
      ...generation,
      output: null,
      latencySeconds: (Date.now() - startedAt) / 1000,
      httpStatus: response.status,
      error: `OpenAI HTTP ${response.status}`,
    });
    return null;
  }

  const payload = (await response.json()) as OpenAIResponsePayload;
  const text = extractOutputText(payload);

  await captureAiGeneration(params.request, {
    ...generation,
    output: text || null,
    inputTokens: payload.usage?.input_tokens,
    outputTokens: payload.usage?.output_tokens,
    latencySeconds: (Date.now() - startedAt) / 1000,
    httpStatus: response.status,
  });

  return text ? stripResponseWrapper(text) : null;
};

// Handles one Memory Keeper generation request.
export async function POST(request: NextRequest) {
  const authContext = await getAuthenticatedRouteContext(request, 'Memory Keeper');

  if (isRouteError(authContext)) {
    return authContext;
  }

  const rateLimitError = checkApiRateLimit('ai-memory-keeper', authContext.user.id);

  if (rateLimitError) {
    return rateLimitError;
  }

  const payload = await readJsonBody<MemoryKeeperRequestPayload>(request, {
    maxBytes: 64 * 1024,
    errorMessage: 'Memory Keeper request is too large.',
  });

  if (isApiError(payload)) {
    return payload;
  }

  const action = String(payload.action ?? '');
  const selectedText = clampText(payload.selectedText, 4000);

  if (!isMemoryKeeperCreativeAction(action)) {
    return NextResponse.json({ success: false, error: 'Unsupported memory action.' }, { status: 400 });
  }

  if (!hasTripContext(payload.context)) {
    return NextResponse.json({ success: false, error: 'Missing trip context.' }, { status: 400 });
  }

  const fallback = createMemoryKeeperTemplate(action, payload.context, selectedText);
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MEMORY_KEEPER_MODEL || process.env.OPENAI_COMPANION_MODEL || process.env.OPENAI_POLISH_MODEL || 'gpt-5.2';

  if (!apiKey) {
    await captureServerEvent(request, authContext.user.id, 'memory_keeper_generated', { action, method: 'template' });

    return NextResponse.json({
      success: true,
      result: fallback,
      method: 'template',
    });
  }

  try {
    const result = await callOpenAIText({
      request,
      distinctId: authContext.user.id,
      traceId: createAiTraceId(),
      action,
      apiKey,
      model,
      userPrompt: buildMemoryKeeperPromptInput(action, payload.context, selectedText),
    });

    await captureServerEvent(request, authContext.user.id, 'memory_keeper_generated', {
      action,
      method: result ? 'ai' : 'template',
    });

    return NextResponse.json({
      success: true,
      result: result || fallback,
      method: result ? 'ai' : 'template',
    });
  } catch {
    return NextResponse.json({
      success: true,
      result: fallback,
      method: 'template',
    });
  }
}
