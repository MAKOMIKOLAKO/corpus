import { callGemini as callGeminiClient } from '@/lib/geminiClient'

const GEMINI_MODEL = 'gemini-2.5-flash'

export async function callGemini(
  prompt: string,
  systemInstruction: string,
  temperature: number = 0,
  expectJson: boolean = true,
  options?: {
    feature?: string
    userId?: string | null
    model?: string
    maxOutputTokens?: number
    thinkingBudget?: number
  }
): Promise<string> {
  return callGeminiClient({
    model: options?.model ?? GEMINI_MODEL,
    prompt,
    systemPrompt: systemInstruction,
    temperature,
    maxOutputTokens: options?.maxOutputTokens,
    thinkingBudget: options?.thinkingBudget,
    feature: options?.feature ?? 'other',
    userId: options?.userId ?? null,
    responseMimeType: expectJson ? 'application/json' : undefined,
  })
}

export function safeParseJson<T>(text: string, fallback: T): T {
  try {
    // Strip markdown code fences if present
    const cleaned = text.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')
    return JSON.parse(cleaned) as T
  } catch {
    console.error('[geminiResearch] JSON parse failed:', text.slice(0, 200))
    return fallback
  }
}
