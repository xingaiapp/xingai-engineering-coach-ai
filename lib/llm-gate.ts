import { createDailyLimiter, getClientIp, parseLimit } from "./daily-limit";

const limiter = createDailyLimiter({
  perClient: parseLimit(process.env.COACH_LLM_DAILY_LIMIT, 15),
  global: parseLimit(process.env.COACH_LLM_DAILY_GLOBAL_LIMIT, 300),
});

/**
 * True when this request may spend one Claude call today. When false the engines
 * use their free heuristic path, so users still get an exercise or review.
 * Only counts when ANTHROPIC_API_KEY is set, so local runs never burn the budget.
 */
export function llmAllowed(request: Request): boolean {
  if (!process.env.ANTHROPIC_API_KEY) return true;
  return limiter.consume(getClientIp(request)).ok;
}
