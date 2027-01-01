import { estimateTokens } from "./token-counter";

// The chronological prefix was previously charged and then discarded.
// Positive costs make scanning backwards equivalent, including an oversized
// newest message, tied timestamps and unlimited budgets.
export function recentWindowStart(pool: readonly { content: string }[], budget: number) {
  if (!(budget > 0)) return 0;
  let remaining = budget;
  for (let i = pool.length - 1; i >= 0; i--) {
    remaining -= estimateTokens(pool[i].content) + 4;
    if (remaining < 0) return i + 1;
  }
  return 0;
}
