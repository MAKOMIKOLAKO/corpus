export const GEMINI_PRICING = {
  'gemini-2.5-flash': {
    inputPricePerMillion: 0.30,
    outputPricePerMillion: 2.50,
    currency: 'USD',
  },
} as const;

export type GeminiPricedModel = keyof typeof GEMINI_PRICING;

function getPricing(model: string) {
  const pricing = GEMINI_PRICING[model as GeminiPricedModel];
  if (!pricing) {
    console.warn(`[GEMINI PRICING WARNING] Missing pricing for model=${model}. Defaulting costs to $0.00.`);
    return {
      inputPricePerMillion: 0,
      outputPricePerMillion: 0,
      currency: 'USD',
    };
  }
  return pricing;
}

export function computeCost(model: string, inputTokens: number, outputTokens: number) {
  const pricing = getPricing(model);
  const inputCost = (inputTokens / 1_000_000) * pricing.inputPricePerMillion;
  const outputCost = (outputTokens / 1_000_000) * pricing.outputPricePerMillion;
  return {
    inputCost,
    outputCost,
    totalCost: inputCost + outputCost,
  };
}
