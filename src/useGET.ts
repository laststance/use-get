/**
 * `useGET` — Suspense-integrated GET hook with NO long-lived cache.
 *
 * Semantics:
 *   - First caller for a (url + params) key creates a Promise and kicks off
 *     the axios GET.
 *   - Concurrent callers with the same key share that in-flight Promise
 *     (request coalescing — the browser itself doesn't dedupe concurrent
 *     HTTP requests, so forcing two identical ones would just waste
 *     bandwidth with no benefit).
 *   - Once the last subscriber unmounts — or the Promise settles and no
 *     fresh caller has joined in — the entry is evicted from the registry.
 *   - A remount after eviction fires a new request (the "no cache"
 *     guarantee: no stale data persists across unmount/remount).
 *
 * Why not `useRef` / `useState(() => ({}))` / `useId()` as the key?
 *   React 19 discards non-committed hook state when a component's initial
 *   render suspends. On retry, a fresh state is allocated — so per-component
 *   keys (useId, useRef, useState-owner) change between the first suspension
 *   and the post-resolution re-render, leading to duplicate requests. Only
 *   MODULE-level state survives Suspense retries reliably.
 *
 * HTTP freshness (Cache-Control, ETag, 304) is delegated to the browser's
 * own HTTP cache and Service Workers. This library stays intentionally
 * small and does not reimplement those semantics.
 */
import { use, useEffect } from 'react'

import { client } from './client'
import { withRetry } from './retry'

export interface UseGETOptions {
  /** Query string params. Stringified for the internal key. */
  params?: Record<string, unknown>
  /** Per-request headers (merged over configureClient headers). */
  headers?: Record<string, string>
  /** Retry budget (default 3). GET is idempotent, so retrying is safe. */
  retries?: number
  /** Request timeout in ms (default 10_000). */
  timeout?: number
}

interface Entry {
  promise: Promise<unknown>
  controller: AbortController
  /**
   * How many committed components currently consume this entry. Entries
   * with refCount=0 AND a settled Promise become eligible for eviction.
   */
  refCount: number
  /** True once the Promise has resolved or rejected. */
  settled: boolean
  /**
   * Pending eviction timer. We delay actual deletion so that React
   * StrictMode's mount→unmount→remount cycle (and quick Suspense
   * fallback→retry cycles) can reclaim the entry within the window
   * instead of seeing it vanish and firing a duplicate request.
   */
  evictionTimer: ReturnType<typeof setTimeout> | null
}

const registry = new Map<string, Entry>()

/**
 * Test-only: drop all in-flight and cached entries. Real apps should not
 * call this; it exists so test suites can reset state between cases.
 * @internal
 */
export function __resetRegistry(): void {
  for (const entry of registry.values()) {
    if (entry.evictionTimer !== null) clearTimeout(entry.evictionTimer)
    if (!entry.settled) entry.controller.abort()
  }
  registry.clear()
}

/**
 * StrictMode remount happens within a single microtask tick, so even a
 * very short delay is enough to cover it. We keep this tight so true
 * unmount→remount (user navigation) still refetches.
 */
const EVICTION_GRACE_MS = 50

/**
 * Schedule eviction if the entry is settled and has no live subscribers.
 * Safe to call repeatedly — only one timer at a time per entry.
 */
function scheduleEviction(key: string): void {
  const e = registry.get(key)
  if (!e || !e.settled || e.refCount !== 0) return
  if (e.evictionTimer !== null) return
  e.evictionTimer = setTimeout(() => {
    const current = registry.get(key)
    if (current && current.settled && current.refCount === 0) {
      registry.delete(key)
    }
  }, EVICTION_GRACE_MS)
}

/**
 * A new subscriber joined in time — cancel any pending eviction so the
 * entry (and its in-flight or resolved promise) survives.
 */
function cancelEviction(key: string): void {
  const e = registry.get(key)
  if (e && e.evictionTimer !== null) {
    clearTimeout(e.evictionTimer)
    e.evictionTimer = null
  }
}

/**
 * Fetch data with Suspense integration. Throws to the nearest Suspense
 * boundary while pending, and to the nearest Error Boundary on failure.
 *
 * @example
 *   function UserCard({ id }: { id: number }) {
 *     const user = useGET<User>(`/api/users/${id}`)
 *     return <div>{user.name}</div>
 *   }
 *
 *   <ErrorBoundary fallback={<Err />}>
 *     <Suspense fallback={<Spinner />}>
 *       <UserCard id={1} />
 *     </Suspense>
 *   </ErrorBoundary>
 */
export function useGET<T>(url: string, options: UseGETOptions = {}): T {
  const key = `${url}:${
    options.params ? JSON.stringify(options.params) : ''
  }`

  let entry = registry.get(key)
  if (!entry) {
    const controller = new AbortController()
    const newEntry: Entry = {
      // promise assigned below so the `.finally` callback can reference
      // `newEntry` (and thus `settled` / `refCount`).
      promise: undefined as unknown as Promise<unknown>,
      controller,
      refCount: 0,
      settled: false,
      evictionTimer: null,
    }
    newEntry.promise = withRetry(
      () =>
        client
          .get<T>(url, {
            params: options.params,
            headers: options.headers,
            signal: controller.signal,
            timeout: options.timeout ?? 10_000,
          })
          .then((response) => response.data),
      { retries: options.retries ?? 3 },
    ).finally(() => {
      newEntry.settled = true
      // If no component ever mounted to consume this (e.g. navigation
      // away mid-flight), start the eviction clock. A late mount within
      // the grace window will still reclaim the entry.
      scheduleEviction(key)
    })
    registry.set(key, newEntry)
    entry = newEntry
  }

  useEffect(() => {
    // Effect ran → a committed mount exists. Cancel any pending eviction
    // from a prior unmount or settlement, then claim a ref.
    cancelEviction(key)
    const current = registry.get(key)
    if (current) {
      current.refCount += 1
    }
    return () => {
      const e = registry.get(key)
      if (e) {
        e.refCount -= 1
        if (e.refCount === 0) {
          // Last subscriber leaving: abort if still in flight, schedule
          // eviction with a grace window so a StrictMode remount (or a
          // fast re-mount via navigation) can reclaim the entry.
          if (!e.settled) e.controller.abort()
          scheduleEviction(key)
        }
      }
    }
  }, [key])

  return use(entry.promise as Promise<T>)
}
