/**
 * HTTP error classification utilities.
 *
 * These are plain functions (no hooks) because classification is often done
 * inside Error Boundary `componentDidCatch` or user-land `onError` callbacks
 * where React hooks are unavailable.
 *
 * @example
 *   try { await mutate(payload) }
 *   catch (err) {
 *     if (isRetryable(err)) showRetryButton()
 *     else if (isClientError(err)) showValidationError(err)
 *     else throw err // let Error Boundary handle
 *   }
 */
import axios, { type AxiosError } from 'axios'

/**
 * Extract HTTP status from an unknown error. Returns undefined for
 * non-axios errors or network failures without a response.
 */
export function getStatus(err: unknown): number | undefined {
  return axios.isAxiosError(err) ? err.response?.status : undefined
}

export function isClientError(err: unknown): boolean {
  const status = getStatus(err)
  return status !== undefined && status >= 400 && status < 500
}

export function isServerError(err: unknown): boolean {
  const status = getStatus(err)
  return status !== undefined && status >= 500 && status < 600
}

/**
 * Retryable per RFC 7231 §6 and common gateway semantics:
 *   - 408 Request Timeout: client should retry after network blip
 *   - 429 Too Many Requests: retry after rate-limit window (honor Retry-After)
 *   - 500/502/503/504: transient server/gateway failures
 *   - ECONNABORTED: axios' timeout code
 *
 * Notably NOT retryable: 400, 401, 403, 404, 409, 422 — these are semantic
 * errors that won't resolve on their own and retrying masks bugs.
 */
export function isRetryable(err: unknown): boolean {
  const status = getStatus(err)
  if (
    status === 408 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  ) {
    return true
  }
  // Timeout or abort surfaces as a code, not a status.
  return axios.isAxiosError(err) && err.code === 'ECONNABORTED'
}

/**
 * Parse `Retry-After` header per RFC 7231 §7.1.3.
 *
 * We only support the seconds form (most APIs use it). HTTP-date form is
 * rare enough that we return null and let exponential backoff take over.
 * Returns milliseconds, or null if the header is missing/unparseable.
 */
export function parseRetryAfter(err: AxiosError): number | null {
  const headers = err.response?.headers
  // Axios lowercases header names in the response, but not strictly — check
  // both to be safe against custom adapters.
  const raw =
    headers?.['retry-after'] ??
    (headers as Record<string, unknown> | undefined)?.['Retry-After']
  if (raw == null) return null
  const seconds = Number(raw)
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null
}
