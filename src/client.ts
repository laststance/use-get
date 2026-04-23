/**
 * Module-level axios instance with a Proxy wrapper.
 *
 * Why a Proxy instead of exporting the instance directly?
 *   - `configureClient()` can be called at any point during app startup, and
 *     consumers may import `client` before configuration runs. A Proxy lets us
 *     swap the underlying `instance` without breaking existing references.
 *   - This is the "provider-less" trade-off: we gain ergonomics (no Context)
 *     at the cost of mutability. Tests should avoid calling configureClient
 *     mid-test or reset it in afterEach.
 *
 * @example
 *   configureClient({ baseURL: 'https://api.example.com', timeout: 10_000 })
 *   const data = useGET<User>('/users/1')
 */
import axios, {
  type AxiosInstance,
  type CreateAxiosDefaults,
} from 'axios'

type HeaderValue = string | (() => string)

export interface ConfigureClientOptions
  extends Omit<CreateAxiosDefaults, 'headers'> {
  /**
   * Header map with optional factory values for tokens that rotate
   * (e.g., refresh on every request). Factories run per-request.
   */
  headers?: Record<string, HeaderValue>
}

// The mutable instance behind the Proxy. Replaced wholesale by configureClient.
let instance: AxiosInstance = axios.create({ timeout: 10_000 })

/**
 * Configure the global axios instance used by every hook.
 *
 * Call once at app startup (before React mounts) to avoid races where a
 * component starts fetching with the default instance, then the configured
 * instance takes over mid-flight. If you must call it later, accept that
 * in-flight requests use the old instance and only new ones use the new one.
 */
export function configureClient(config: ConfigureClientOptions = {}): void {
  const { headers, ...rest } = config
  instance = axios.create({
    timeout: 10_000,
    ...rest,
  })

  // Header factories: we install one interceptor per configureClient call and
  // resolve values at request time so rotating tokens (JWT refresh) work.
  if (headers) {
    instance.interceptors.request.use((req) => {
      for (const [key, value] of Object.entries(headers)) {
        req.headers.set(key, typeof value === 'function' ? value() : value)
      }
      return req
    })
  }
}

/**
 * Proxy that forwards every property access to the current `instance`.
 * Import this (not `axios` directly) from hooks so configuration applies.
 */
export const client = new Proxy({} as AxiosInstance, {
  get(_target, prop, receiver) {
    const value = Reflect.get(instance, prop, receiver)
    // Methods on axios are bound to the instance via lookups; re-bind so
    // `client.get(...)` doesn't lose `this` when the Proxy forwards it.
    return typeof value === 'function' ? value.bind(instance) : value
  },
})
