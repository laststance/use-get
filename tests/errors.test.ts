/**
 * Unit tests for HTTP error classification.
 * These run in the browser (Vitest Browser Mode) but don't touch the DOM.
 */
import axios, { AxiosError } from 'axios'
import { describe, expect, it } from 'vitest'

import {
  getStatus,
  isClientError,
  isRetryable,
  isServerError,
  parseRetryAfter,
} from '../src/errors'

/** Construct an AxiosError with a synthetic response for testing. */
function makeAxiosError(
  status: number,
  headers: Record<string, string> = {},
): AxiosError {
  const err = new AxiosError('Request failed', `ERR_${status}`)
  err.response = {
    data: null,
    status,
    statusText: '',
    headers,
    // @ts-expect-error — config is required by type but not used by our code
    config: {},
  }
  return err
}

describe('getStatus', () => {
  it('returns the response status for axios errors', () => {
    expect(getStatus(makeAxiosError(404))).toBe(404)
    expect(getStatus(makeAxiosError(500))).toBe(500)
  })

  it('returns undefined for non-axios errors', () => {
    expect(getStatus(new Error('boom'))).toBeUndefined()
    expect(getStatus(null)).toBeUndefined()
    expect(getStatus('string error')).toBeUndefined()
  })

  it('returns undefined when axios error has no response (network failure)', () => {
    const err = new AxiosError('Network Error')
    expect(getStatus(err)).toBeUndefined()
  })
})

describe('isClientError', () => {
  it.each([400, 401, 403, 404, 418, 422, 499])(
    'returns true for %i',
    (status) => {
      expect(isClientError(makeAxiosError(status))).toBe(true)
    },
  )

  it.each([200, 301, 500, 503])('returns false for %i', (status) => {
    expect(isClientError(makeAxiosError(status))).toBe(false)
  })

  it('returns false for non-axios errors', () => {
    expect(isClientError(new Error('x'))).toBe(false)
  })
})

describe('isServerError', () => {
  it.each([500, 502, 503, 504, 599])('returns true for %i', (status) => {
    expect(isServerError(makeAxiosError(status))).toBe(true)
  })

  it.each([200, 404, 499, 600])('returns false for %i', (status) => {
    expect(isServerError(makeAxiosError(status))).toBe(false)
  })
})

describe('isRetryable', () => {
  it.each([408, 429, 500, 502, 503, 504])(
    'returns true for retryable status %i',
    (status) => {
      expect(isRetryable(makeAxiosError(status))).toBe(true)
    },
  )

  it.each([400, 401, 403, 404, 422])(
    'returns false for non-retryable status %i',
    (status) => {
      expect(isRetryable(makeAxiosError(status))).toBe(false)
    },
  )

  it('returns true for axios timeout errors (ECONNABORTED)', () => {
    const err = new AxiosError('timeout', 'ECONNABORTED')
    expect(isRetryable(err)).toBe(true)
  })

  it('returns false for non-axios errors', () => {
    expect(isRetryable(new Error('boom'))).toBe(false)
  })
})

describe('parseRetryAfter', () => {
  it('parses seconds and returns milliseconds', () => {
    const err = makeAxiosError(429, { 'retry-after': '5' })
    expect(parseRetryAfter(err)).toBe(5000)
  })

  it('returns null when header is missing', () => {
    const err = makeAxiosError(429)
    expect(parseRetryAfter(err)).toBeNull()
  })

  it('returns null for non-numeric values (HTTP-date form unsupported)', () => {
    const err = makeAxiosError(429, { 'retry-after': 'Wed, 21 Oct 2026 07:28:00 GMT' })
    expect(parseRetryAfter(err)).toBeNull()
  })

  it('returns null for negative values (treated as invalid)', () => {
    const err = makeAxiosError(429, { 'retry-after': '-1' })
    expect(parseRetryAfter(err)).toBeNull()
  })
})

describe('axios.isAxiosError interop', () => {
  it('getStatus composes with axios.isAxiosError', () => {
    const err = makeAxiosError(403)
    expect(axios.isAxiosError(err)).toBe(true)
    expect(getStatus(err)).toBe(403)
  })
})
