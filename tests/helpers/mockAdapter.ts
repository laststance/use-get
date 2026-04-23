/**
 * Test helper: install a custom axios adapter via configureClient.
 *
 * Why this over MSW:
 *   - Runs entirely inside the test, no Service Worker registration
 *   - Synchronous setup (no worker.start() await)
 *   - Works identically in Node and Browser modes
 *
 * The handler receives the full AxiosRequestConfig and returns (or throws)
 * a synthetic response. Throw an object with `.response` to simulate an
 * HTTP error with a status code.
 */
import axios, {
  type AxiosHeaders,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios'

import { configureClient } from '../../src/client'

export interface MockResponse<T = unknown> {
  status?: number
  data?: T
  headers?: Record<string, string>
}

export type MockHandler = (
  config: InternalAxiosRequestConfig,
) => Promise<MockResponse> | MockResponse

/**
 * Install a handler on the global client. The handler is invoked for
 * every request. Pair with a call counter if you need to assert request count.
 *
 * @example
 *   const counts = { calls: 0 }
 *   installMockAdapter((config) => {
 *     counts.calls += 1
 *     if (config.url === '/users/1') return { data: { id: 1 } }
 *     return { status: 404, data: { error: 'not found' } }
 *   })
 */
export function installMockAdapter(handler: MockHandler): void {
  configureClient({
    adapter: async (config) => {
      const result = await handler(config as InternalAxiosRequestConfig)
      const status = result.status ?? 200

      const response: AxiosResponse = {
        data: result.data,
        status,
        statusText: statusText(status),
        headers: result.headers ?? {},
        config: config as InternalAxiosRequestConfig,
        // Minimal request stub — axios uses it only for error reconstruction.
        request: {},
      }

      // axios' dispatchRequest does NOT call settle() on custom adapter
      // returns (that's only done by built-in xhr/http/fetch adapters).
      // We must explicitly reject for non-2xx so downstream error paths fire.
      if (status >= 400) {
        const error = new axios.AxiosError(
          `Request failed with status ${status}`,
          `ERR_${status}`,
          config as InternalAxiosRequestConfig,
          response.request,
          response,
        )
        throw error
      }

      return response
    },
  })
}

function statusText(status: number): string {
  const map: Record<number, string> = {
    200: 'OK',
    201: 'Created',
    204: 'No Content',
    400: 'Bad Request',
    401: 'Unauthorized',
    404: 'Not Found',
    408: 'Request Timeout',
    429: 'Too Many Requests',
    500: 'Internal Server Error',
    502: 'Bad Gateway',
    503: 'Service Unavailable',
    504: 'Gateway Timeout',
  }
  return map[status] ?? 'Unknown'
}

/**
 * Wrap a MockHandler to record each call. Useful for asserting "no cache"
 * behavior (2 components → 2 requests).
 */
export function recordingHandler(handler: MockHandler): {
  handler: MockHandler
  calls: InternalAxiosRequestConfig[]
} {
  const calls: InternalAxiosRequestConfig[] = []
  return {
    calls,
    handler: (config) => {
      calls.push(config)
      return handler(config)
    },
  }
}

// Re-export AxiosHeaders for test convenience if needed.
export type { AxiosHeaders }
