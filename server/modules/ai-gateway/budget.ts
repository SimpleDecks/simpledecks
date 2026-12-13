export interface ModelPricingUsdPerMillion {
  readonly inputPerMillion: number;
  readonly outputPerMillion: number;
}

export interface TokenUsage {
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly totalTokens: number;
}

export interface BudgetLimits {
  readonly maxCostPerTurnUsd: number;
  readonly maxDailyCostUsd: number;
}

export class BudgetExceededError extends Error {
  public readonly code: 'TURN_BUDGET_EXCEEDED' | 'DAILY_BUDGET_EXCEEDED';

  constructor(code: 'TURN_BUDGET_EXCEEDED' | 'DAILY_BUDGET_EXCEEDED', message: string) {
    super(message);
    this.name = 'BudgetExceededError';
    this.code = code;
  }
}

export const DEFAULT_BUDGET_LIMITS: BudgetLimits = {
  maxCostPerTurnUsd: 0.15,
  maxDailyCostUsd: 2.0,
};

/**
 * Modo sem teto bloqueante para uso local com checkpoints interativos de 10 em 10 ciclos.
 */
export const UNLIMITED_BUDGET_LIMITS: BudgetLimits = {
  maxCostPerTurnUsd: Number.POSITIVE_INFINITY,
  maxDailyCostUsd: Number.POSITIVE_INFINITY,
};

/**
 * Tabela conservadora de preços em USD por 1M de tokens.
 * Modelos desconhecidos usam fallback conservador para impedir estouro silencioso.
 */
const MODEL_PRICING_TABLE: Readonly<Record<string, ModelPricingUsdPerMillion>> = {
  'deepseek/deepseek-v4.1-flash': { inputPerMillion: 0.045, outputPerMillion: 0.5 },
  'deepseek/deepseek-chat': { inputPerMillion: 0.3, outputPerMillion: 1.2 },
  'deepseek/deepseek-r1': { inputPerMillion: 0.55, outputPerMillion: 2.19 },
  'anthropic/claude-sonnet-4': { inputPerMillion: 3.0, outputPerMillion: 15.0 },
  'openai/gpt-4o-mini': { inputPerMillion: 0.15, outputPerMillion: 0.6 },
};

const FALLBACK_PRICING: ModelPricingUsdPerMillion = {
  inputPerMillion: 1.0,
  outputPerMillion: 4.0,
};

export function getModelPricing(model: string): ModelPricingUsdPerMillion {
  const normalized = model.trim().toLowerCase();
  return MODEL_PRICING_TABLE[normalized] ?? FALLBACK_PRICING;
}

export function estimateTokensFromText(text: string): number {
  if (text.length === 0) {
    return 0;
  }
  return Math.max(1, Math.ceil(text.length / 3.5));
}

export function calculateCostUsd(model: string, usage: TokenUsage): number {
  const pricing = getModelPricing(model);
  const inputCost = (usage.promptTokens / 1_000_000) * pricing.inputPerMillion;
  const outputCost = (usage.completionTokens / 1_000_000) * pricing.outputPerMillion;
  return Number((inputCost + outputCost).toFixed(6));
}

export class AIBudgetGuard {
  private readonly limits: BudgetLimits;
  private readonly nowProvider: () => Date;
  private dayKey: string;
  private dailySpentUsd = 0;

  constructor(limits: Partial<BudgetLimits> = {}, nowProvider: () => Date = () => new Date()) {
    this.limits = {
      maxCostPerTurnUsd: limits.maxCostPerTurnUsd ?? DEFAULT_BUDGET_LIMITS.maxCostPerTurnUsd,
      maxDailyCostUsd: limits.maxDailyCostUsd ?? DEFAULT_BUDGET_LIMITS.maxDailyCostUsd,
    };
    this.nowProvider = nowProvider;
    this.dayKey = this.currentDayKey();
  }

  private currentDayKey(): string {
    return this.nowProvider().toISOString().slice(0, 10);
  }

  private rolloverIfNeeded(): void {
    const today = this.currentDayKey();
    if (today !== this.dayKey) {
      this.dayKey = today;
      this.dailySpentUsd = 0;
    }
  }

  public getDailySpentUsd(): number {
    this.rolloverIfNeeded();
    return Number(this.dailySpentUsd.toFixed(6));
  }

  public getLimits(): BudgetLimits {
    return this.limits;
  }

  /**
   * Verifica se há orçamento disponível antes de iniciar mais uma rodada.
   */
  public assertCanSpend(turnSpentUsd: number, estimatedAdditionalUsd: number): void {
    this.rolloverIfNeeded();
    if (turnSpentUsd + estimatedAdditionalUsd > this.limits.maxCostPerTurnUsd) {
      throw new BudgetExceededError(
        'TURN_BUDGET_EXCEEDED',
        `Limite de orçamento por resposta atingido ($${this.limits.maxCostPerTurnUsd.toFixed(2)} USD).`,
      );
    }
    if (this.dailySpentUsd + estimatedAdditionalUsd > this.limits.maxDailyCostUsd) {
      throw new BudgetExceededError(
        'DAILY_BUDGET_EXCEEDED',
        `Limite diário de orçamento da IA atingido ($${this.limits.maxDailyCostUsd.toFixed(2)} USD).`,
      );
    }
  }

  /**
   * Liquida o custo real gasto em uma rodada.
   */
  public recordSpend(costUsd: number): void {
    this.rolloverIfNeeded();
    if (Number.isFinite(costUsd) && costUsd > 0) {
      this.dailySpentUsd += costUsd;
    }
  }
}
