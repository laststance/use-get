/**
 * Mutation hooks: `usePOST`, `usePUT`, `usePATCH`, `useDELETE`.
 *
 * Why four hooks instead of one `useMutation({ method })`:
 *   - Intent is visible in the Function Body at a glance; greppable.
 *   - Method-specific defaults can diverge if needed (e.g., useDELETE may
 *     want retries:1 in the future since DELETE is idempotent).
 *   - Each public hook is a one-line wrapper over `useMutationInternal`, so
 *     duplication is minimal.
 *
 * Why useTransition + useState (instead of use() like useGET):
 *   - Mutations are user-initiated, not render-initiated. They must return
 *     data to the caller via Promise for await-ability.
 *   - isPending state is useful for button disable/spinner without
 *     suspending the entire subtree.
 *
 * Optimistic updates are intentionally NOT built in. Users compose
 * `useOptimistic` in their component — this keeps our API small and the
 * optimistic state lives where it's consumed.
 */
import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import type { AxiosError } from 'axios'

import { client } from './client'
import { withRetry } from './retry'

type HttpMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export interface MutationConfig<TReq, TRes> {
  /**
   * Static URL or a function that derives the URL from the request payload.
   * Use the function form for REST patterns like `/api/users/:id`.
   */
  url: string | ((req: TReq) => string)
  /**
   * Retry budget. Defaults to 0 — non-idempotent operations should opt in.
   * Safe defaults: usePUT/useDELETE can set retries > 0 (they're idempotent);
   * usePOST/usePATCH should generally stay at 0 to avoid duplicate side effects.
   */
  retries?: number
  onSuccess?: (data: TRes, req: TReq) => void
  onError?: (err: AxiosError, req: TReq) => void
}

export interface MutationResult<TReq, TRes> {
  /** Trigger the mutation. Returns a Promise for await-ability. */
  mutate: (req: TReq) => Promise<TRes>
  /** True while a mutation is in flight (via useTransition). */
  isPending: boolean
  /** Most recent successful response, or null. */
  data: TRes | null
  /** Most recent error, or null. */
  error: AxiosError | null
  /** Clear data and error (useful before navigating away or re-showing a form). */
  reset: () => void
}

function useMutationInternal<TReq, TRes>(
  method: HttpMethod,
  config: MutationConfig<TReq, TRes>,
): MutationResult<TReq, TRes> {
  const [isPending, startTransition] = useTransition()
  const [data, setData] = useState<TRes | null>(null)
  const [error, setError] = useState<AxiosError | null>(null)

  // One AbortController per mount. Aborted on unmount to stop in-flight
  // requests and prevent setState-on-unmounted warnings.
  //
  // We use useRef (not useState) so replacing the controller after `reset()`
  // doesn't trigger a re-render.
  const controllerRef = useRef<AbortController>(new AbortController())
  useEffect(() => {
    const controller = controllerRef.current
    return () => controller.abort()
  }, [])

  // Stable config via ref so the mutate callback doesn't change identity on
  // every render (keeps useEffect-based consumers stable).
  const configRef = useRef(config)
  configRef.current = config

  const mutate = useCallback(
    (req: TReq): Promise<TRes> => {
      return new Promise<TRes>((resolve, reject) => {
        startTransition(async () => {
          const current = configRef.current
          try {
            const url =
              typeof current.url === 'function' ? current.url(req) : current.url

            const response = await withRetry(
              () =>
                client.request<TRes>({
                  url,
                  method,
                  data: req,
                  signal: controllerRef.current.signal,
                }),
              { retries: current.retries ?? 0 },
            )

            setData(response.data)
            setError(null)
            current.onSuccess?.(response.data, req)
            resolve(response.data)
          } catch (err) {
            const axiosErr = err as AxiosError
            setError(axiosErr)
            current.onError?.(axiosErr, req)
            reject(axiosErr)
          }
        })
      })
    },
    [method],
  )

  const reset = useCallback(() => {
    setData(null)
    setError(null)
  }, [])

  return { mutate, isPending, data, error, reset }
}

/**
 * POST — create resources. Defaults to retries:0 because POST is not idempotent.
 *
 * @example
 *   const { mutate: createUser, isPending } = usePOST<CreateUser, User>({
 *     url: '/api/users',
 *   })
 *   await createUser({ name: 'alice' })
 */
export function usePOST<TReq, TRes>(
  config: MutationConfig<TReq, TRes>,
): MutationResult<TReq, TRes> {
  return useMutationInternal<TReq, TRes>('POST', config)
}

/**
 * PUT — replace resources. Idempotent, so retries > 0 is safe.
 *
 * @example
 *   const { mutate: replaceUser } = usePUT<User, User>({
 *     url: (req) => `/api/users/${req.id}`,
 *     retries: 2,
 *   })
 */
export function usePUT<TReq, TRes>(
  config: MutationConfig<TReq, TRes>,
): MutationResult<TReq, TRes> {
  return useMutationInternal<TReq, TRes>('PUT', config)
}

/**
 * PATCH — partial update. Idempotent per RFC 5789 when the patch is.
 *
 * @example
 *   const { mutate: patchUser } = usePATCH<Partial<User> & { id: number }, User>({
 *     url: (req) => `/api/users/${req.id}`,
 *   })
 */
export function usePATCH<TReq, TRes>(
  config: MutationConfig<TReq, TRes>,
): MutationResult<TReq, TRes> {
  return useMutationInternal<TReq, TRes>('PATCH', config)
}

/**
 * DELETE — remove resources. Idempotent, so retries > 0 is safe.
 *
 * @example
 *   const { mutate: deleteUser } = useDELETE<{ id: number }, void>({
 *     url: (req) => `/api/users/${req.id}`,
 *   })
 */
export function useDELETE<TReq, TRes>(
  config: MutationConfig<TReq, TRes>,
): MutationResult<TReq, TRes> {
  return useMutationInternal<TReq, TRes>('DELETE', config)
}
