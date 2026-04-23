/**
 * Retry wrapper with exponential backoff + jitter + Retry-After support.
 *
 * Why a custom implementation instead of axios-retry?
 *   - We want a single code path that works for both useGET and the mutation
 *     hooks (which have different default retry counts: 3 for GET, 0 for
 *     mutations — non-idempotent POSTs should opt in explicitly).
 *   - Pulling in axios-retry adds another dependency for ~30 LOC of logic.
 *
 * Algorithm per attempt:
 *   1. Try the request.
 *   2. On error: if non-retryable or we've exhausted retries, throw.
 *   3. Otherwise wait (Retry-After for 429, else exponential backoff +
 *      random jitter) and try again.
 */
import type { AxiosError } from 'axios'

import { getStatus, isRetryable, parseRetryAfter } from './errors'

export interface WithRetryOptions {
  /** Maximum retry attempts AFTER the initial call. `retries: 3` = 4 total calls. */
  retries: number
  /** Base delay in ms for exponential backoff (default 300). */
  baseDelay?: number
}

/**
 * Run `fn` with retries. On 429 responses, honor `Retry-After` before
 * falling back to exponential backoff + jitter.
 *
 * @example
 *   const data = await withRetry(
 *     () => client.get('/api/users').then(r => r.data),
 *     { retries: 3 }
 *   )
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  opts: WithRetryOptions,
): Promise<T> {
  const baseDelay = opts.baseDelay ?? 300
  let lastError: unknown

  for (let attempt = 0; attempt <= opts.retries; attempt++) {
    try {
      return await fn()
    } catch (err) {
      lastError = err
      // Final attempt OR non-retryable 4xx — surface the error immediately.
      if (attempt === opts.retries || !isRetryable(err)) {
        throw err
      }

      // 429 servers are telling us exactly when to try again; honor that.
      // Otherwise use exponential backoff: 300ms, 600ms, 1200ms, 2400ms, ...
      // plus 0–100ms random jitter to avoid thundering-herd on recovery.
      const retryAfter =
        getStatus(err) === 429 ? parseRetryAfter(err as AxiosError) : null
      const delay =
        retryAfter ?? baseDelay * 2 ** attempt + Math.random() * 100

      await sleep(delay)
    }
  }

  // Unreachable in practice — the loop throws on exhaustion — but TypeScript
  // needs a terminator since the loop's termination depends on runtime state.
  throw lastError
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
