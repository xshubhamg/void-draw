/**
 * Retry schedule for failed saves.
 *
 * Kept pure and tiny so the policy is easy to reason about and test: the first
 * retry is quick, then the delay doubles, and it is clamped so a long outage
 * keeps retrying at a steady, gentle rate instead of hammering the server.
 */
export const RETRY_BASE_MS = 1000;
export const RETRY_MAX_MS = 30_000;
export const SYNC_DEBOUNCE_MS = 1000;

/** Delay before retry `attempt` (1-based), in milliseconds. */
export function retryDelay(attempt: number): number {
  const n = Math.max(1, Math.floor(attempt));
  return Math.min(RETRY_BASE_MS * 2 ** (n - 1), RETRY_MAX_MS);
}
