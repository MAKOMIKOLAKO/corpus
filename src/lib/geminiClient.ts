import 'server-only';
import { prisma, withRetry } from '@/lib/prismaWithRetry';
import { computeCost } from '@/lib/geminiPricing';

const prismaDynamic = prisma as typeof prisma & {
  geminiApiCall: {
    create: (args: unknown) => Promise<unknown>;
  };
};

const DEFAULT_TIMEOUT_MS = 60_000;

type GeminiGenerateRequest = {
  model: string;
  prompt: string;
  systemPrompt?: string;
  temperature?: number;
  maxOutputTokens?: number;
  thinkingBudget?: number;
  timeoutMs?: number;
  feature: string;
  userId?: string | null;
  responseMimeType?: string;
};

type UsageMetadata = {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  totalTokenCount?: number;
};

function getGeminiApiKey(): string {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY;
  if (!key) {
    throw new Error('GEMINI_API_KEY is required');
  }
  return key;
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

// Thinking tokens are billed at the output rate but reported separately from candidatesTokenCount.
function extractUsage(usageMetadata: UsageMetadata | undefined, promptText: string, outputText: string) {
  const estimated = !usageMetadata;
  const inputTokens = usageMetadata?.promptTokenCount ?? estimateTokens(promptText);
  const outputTokens = usageMetadata
    ? (usageMetadata.candidatesTokenCount ?? 0) + (usageMetadata.thoughtsTokenCount ?? 0)
    : estimateTokens(outputText);
  const totalTokens = usageMetadata?.totalTokenCount ?? inputTokens + outputTokens;
  return {
    inputTokens,
    outputTokens,
    totalTokens,
    estimated,
  };
}

function logGeminiCall(params: {
  feature: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalCost: number;
  durationMs: number | null;
  userId?: string | null;
  success: boolean;
  estimated?: boolean;
}) {
  const estimatedSuffix = params.estimated ? ' estimatedTokens=true' : '';
  console.log(
    `[GEMINI] feature=${params.feature} model=${params.model} inputTokens=${params.inputTokens} outputTokens=${params.outputTokens} cost=$${params.totalCost.toFixed(6)} duration=${params.durationMs ?? 0}ms userId=${params.userId ?? 'CRON'} success=${params.success}${estimatedSuffix}`
  );
}

function logGeminiError(params: { feature: string; model: string; error: string; userId?: string | null }) {
  console.error(
    `[GEMINI ERROR] feature=${params.feature} model=${params.model} error=${params.error} userId=${params.userId ?? 'CRON'}`
  );
}

function recordGeminiApiCall(payload: {
  userId?: string | null;
  feature: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  inputCost: number;
  outputCost: number;
  totalCost: number;
  success: boolean;
  errorMessage?: string | null;
  durationMs?: number | null;
}) {
  withRetry(() =>
    prismaDynamic.geminiApiCall.create({
      data: {
        userId: payload.userId ?? null,
        feature: payload.feature,
        model: payload.model,
        inputTokens: payload.inputTokens,
        outputTokens: payload.outputTokens,
        totalTokens: payload.totalTokens,
        inputCost: payload.inputCost,
        outputCost: payload.outputCost,
        totalCost: payload.totalCost,
        success: payload.success,
        errorMessage: payload.errorMessage ?? null,
        durationMs: payload.durationMs ?? null,
      },
    })
  ).catch((error) => {
    console.error('[geminiClient] Failed to record GeminiApiCall', error);
  });
}

export async function callGemini({
  model,
  prompt,
  systemPrompt,
  temperature = 0,
  maxOutputTokens,
  thinkingBudget,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  feature,
  userId,
  responseMimeType,
}: GeminiGenerateRequest): Promise<string> {
  const startedAt = Date.now();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const promptText = `${systemPrompt ?? ''}\n${prompt}`;
  const requestBody: Record<string, unknown> = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature,
      ...(typeof maxOutputTokens === 'number' ? { maxOutputTokens } : {}),
      ...(responseMimeType ? { response_mime_type: responseMimeType } : {}),
      ...(typeof thinkingBudget === 'number' ? { thinkingConfig: { thinkingBudget } } : {}),
    },
  };

  if (systemPrompt) {
    requestBody.systemInstruction = { parts: [{ text: systemPrompt }] };
  }

  const recordFailure = (errorMessage: string, durationMs: number, usageMetadata?: UsageMetadata) => {
    const usage = extractUsage(usageMetadata, promptText, '');
    const cost = computeCost(model, usage.inputTokens, usage.outputTokens);
    recordGeminiApiCall({
      userId,
      feature,
      model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalTokens: usage.totalTokens,
      inputCost: cost.inputCost,
      outputCost: cost.outputCost,
      totalCost: cost.totalCost,
      success: false,
      errorMessage,
      durationMs,
    });
    logGeminiError({ feature, model, error: errorMessage, userId });
  };

  let failureRecorded = false;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': getGeminiApiKey() },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(timeoutMs),
    });

    const durationMs = Date.now() - startedAt;

    if (!response.ok) {
      const errorMessage = await response.text();
      recordFailure(errorMessage, durationMs);
      failureRecorded = true;
      throw new Error(`Gemini API error ${response.status}: ${errorMessage}`);
    }

    const data = await response.json();
    const text: string = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    if (!text) {
      const errorMessage = 'Gemini returned empty response';
      recordFailure(errorMessage, durationMs, data?.usageMetadata);
      failureRecorded = true;
      throw new Error(errorMessage);
    }

    const usage = extractUsage(data?.usageMetadata, promptText, text);
    const cost = computeCost(model, usage.inputTokens, usage.outputTokens);
    recordGeminiApiCall({
      userId,
      feature,
      model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalTokens: usage.totalTokens,
      inputCost: cost.inputCost,
      outputCost: cost.outputCost,
      totalCost: cost.totalCost,
      success: true,
      durationMs,
    });
    logGeminiCall({
      feature,
      model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalCost: cost.totalCost,
      durationMs,
      userId,
      success: true,
      estimated: usage.estimated,
    });

    return text.trim();
  } catch (error) {
    if (!failureRecorded) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown Gemini error';
      recordFailure(errorMessage, Date.now() - startedAt);
    }
    throw error;
  }
}
