/**
 * Unit tests for the retry wrapper.
 *
 * We use real timers with small baseDelay so tests complete quickly but
 * the timing code path is fully exercised. Fake timers introduce their own
 * complications with Promise microtasks and the retry loop's async nature.
 */
import { AxiosError } from 'axios'
import { describe, expect, it, vi } from 'vitest'

import { withRetry } from '../src/retry'

function axiosErrorWithStatus(
  status: number,
  headers: Record<string, string> = {},
): AxiosError {
  const err = new AxiosError(`HTTP ${status}`, `ERR_${status}`)
  err.response = {
    data: null,
    status,
    statusText: '',
    headers,
    // @ts-expect-error — minimal stub, config is not used in our code paths
    config: {},
  }
  return err
}

describe('withRetry', () => {
  it('returns the result on first success without retrying', async () => {
    const fn = vi.fn(async () => 'ok')
    const result = await withRetry(fn, { retries: 3 })
    expect(result).toBe('ok')
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('retries retryable errors up to the budget', async () => {
    let calls = 0
    const fn = vi.fn(async () => {
      calls += 1
      // Succeed on 3rd call
      if (calls < 3) throw axiosErrorWithStatus(503)
      return 'ok'
    })

    const result = await withRetry(fn, { retries: 3, baseDelay: 1 })
    expect(result).toBe('ok')
    expect(fn).toHaveBeenCalledTimes(3)
  })

  it('throws after exhausting the retry budget', async () => {
    const fn = vi.fn(async () => {
      throw axiosErrorWithStatus(503)
    })

    await expect(withRetry(fn, { retries: 2, baseDelay: 1 })).rejects.toThrow()
    // 1 initial + 2 retries = 3 calls
    expect(fn).toHaveBeenCalledTimes(3)
  })

  it('does NOT retry non-retryable 4xx errors', async () => {
    const fn = vi.fn(async () => {
      throw axiosErrorWithStatus(400)
    })

    await expect(withRetry(fn, { retries: 3, baseDelay: 1 })).rejects.toThrow()
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('does NOT retry non-axios errors (they surface immediately)', async () => {
    const fn = vi.fn(async () => {
      throw new Error('regular error')
    })

    await expect(withRetry(fn, { retries: 3, baseDelay: 1 })).rejects.toThrow(
      'regular error',
    )
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('honors Retry-After header on 429 (uses header value, not backoff)', async () => {
    const start = Date.now()
    let calls = 0
    const fn = vi.fn(async () => {
      calls += 1
      if (calls === 1) throw axiosErrorWithStatus(429, { 'retry-after': '1' })
      return 'ok'
    })

    // Retry-After: 1 second. Use a generous lower bound to account for
    // scheduler jitter (>=900ms rather than ==1000ms).
    const result = await withRetry(fn, { retries: 2, baseDelay: 1 })
    const elapsed = Date.now() - start

    expect(result).toBe('ok')
    expect(fn).toHaveBeenCalledTimes(2)
    expect(elapsed).toBeGreaterThanOrEqual(900)
  })

  it('applies exponential backoff on 5xx (not Retry-After)', async () => {
    const times: number[] = []
    const start = Date.now()
    let calls = 0
    const fn = vi.fn(async () => {
      times.push(Date.now() - start)
      calls += 1
      if (calls < 3) throw axiosErrorWithStatus(500)
      return 'ok'
    })

    // baseDelay: 10 → waits of ~10ms, ~20ms. 3 calls total.
    await withRetry(fn, { retries: 2, baseDelay: 10 })
    expect(fn).toHaveBeenCalledTimes(3)
    // Attempt 2 fires after attempt 1's backoff (~10ms + jitter).
    expect(times[1]).toBeGreaterThanOrEqual(10)
    // Attempt 3 fires after attempt 2's backoff (~20ms + jitter) from attempt 2.
    expect(times[2]! - times[1]!).toBeGreaterThanOrEqual(20)
  })

  it('retries ECONNABORTED (timeout)', async () => {
    let calls = 0
    const fn = vi.fn(async () => {
      calls += 1
      if (calls === 1) {
        const err = new AxiosError('timeout', 'ECONNABORTED')
        throw err
      }
      return 'ok'
    })

    const result = await withRetry(fn, { retries: 2, baseDelay: 1 })
    expect(result).toBe('ok')
    expect(fn).toHaveBeenCalledTimes(2)
  })
})
