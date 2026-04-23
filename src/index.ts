/**
 * `@laststance/use-get` — public entry point.
 *
 * NO CACHE BY DESIGN. Delegate caching to the browser's HTTP layer
 * (Cache-Control, ETag, 304 Not Modified) and Service Workers. If you need
 * request deduplication, query key management, or background revalidation,
 * reach for TanStack Query — this library is a complement, not a competitor.
 */
export { client, configureClient, type ConfigureClientOptions } from './client'
export {
  getStatus,
  isClientError,
  isRetryable,
  isServerError,
  parseRetryAfter,
} from './errors'
export {
  useDELETE,
  usePATCH,
  usePOST,
  usePUT,
  type MutationConfig,
  type MutationResult,
} from './mutations'
export { useGET, type UseGETOptions } from './useGET'
