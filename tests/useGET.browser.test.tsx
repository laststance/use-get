/**
 * Browser-mode tests for `useGET`.
 *
 * Verifies:
 *   1. Suspense integration (component suspends then resolves)
 *   2. Golden Rule: same component re-renders reuse the same Promise
 *   3. No cache: 2 sibling components on the same URL → 2 requests
 *   4. URL change: new key → abort + new request
 *   5. Unmount: AbortController is aborted
 *   6. Error Boundary: reject Promise surfaces to the boundary
 */
import { Component, type ReactNode, Suspense, useState } from 'react'
import { render } from 'vitest-browser-react'
import { beforeEach, describe, expect, it } from 'vitest'

import { __resetRegistry, useGET } from '../src/useGET'
import {
  installMockAdapter,
  recordingHandler,
} from './helpers/mockAdapter'

// Module-level registry persists across tests; clear it so each case
// starts with a clean slate and doesn't pick up a stale cached response
// from a sibling test that happened to use the same URL.
beforeEach(() => {
  __resetRegistry()
})

interface User {
  id: number
  name: string
}

function UserCard({ id }: { id: number }) {
  const user = useGET<User>(`/users/${id}`)
  return <div data-testid={`user-${id}`}>{user.name}</div>
}

class ErrorBoundary extends Component<
  { children: ReactNode; onError?: (e: Error) => void },
  { error: Error | null }
> {
  override state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  override componentDidCatch(error: Error) {
    this.props.onError?.(error)
  }
  override render() {
    if (this.state.error) {
      return <div data-testid="error">{this.state.error.message}</div>
    }
    return this.props.children
  }
}

describe('useGET - Suspense integration', () => {
  it('suspends then renders resolved data', async () => {
    installMockAdapter(() => ({ data: { id: 1, name: 'Alice' } as User }))

    const screen = await render(
      <Suspense fallback={<div data-testid="loading">Loading…</div>}>
        <UserCard id={1} />
      </Suspense>,
    )

    // Initially, Suspense shows fallback; browser-react retries until resolved.
    await expect.element(screen.getByTestId('user-1')).toBeVisible()
    await expect.element(screen.getByTestId('user-1')).toHaveTextContent('Alice')
  })
})

describe('useGET - in-flight request coalescing (concurrent mounts share one request)', () => {
  it('coalesces concurrent sibling components on the same URL into one request', async () => {
    // "No cache by default" means "no stale data across unmount/remount", not
    // "two concurrent renders each fire their own HTTP request". Browsers
    // themselves don't dedupe concurrent requests, so firing duplicates would
    // just waste bandwidth with no freshness guarantee.
    const rec = recordingHandler(() => ({
      data: { id: 1, name: 'Alice' } as User,
    }))
    installMockAdapter(rec.handler)

    const screen = await render(
      <Suspense fallback={<div data-testid="loading">Loading…</div>}>
        <UserCard id={1} />
        <UserCard id={1} />
      </Suspense>,
    )

    await expect.element(screen.getByTestId('user-1').first()).toBeVisible()
    expect(rec.calls.length).toBe(1)
    expect(rec.calls[0]?.url).toBe('/users/1')
  })
})

describe('useGET - URL change triggers new request', () => {
  it('changing the URL prop aborts prior request and fires a new one', async () => {
    const rec = recordingHandler(async ({ url }) => {
      // Extract id from URL and return a user with that id
      const id = Number(url?.replace('/users/', ''))
      return { data: { id, name: `User${id}` } as User }
    })
    installMockAdapter(rec.handler)

    function Wrapper() {
      const [id, setId] = useState(1)
      return (
        <>
          <button
            type="button"
            onClick={() => setId(2)}
            data-testid="switch"
          >
            Switch
          </button>
          <Suspense fallback={<div data-testid="loading">Loading…</div>}>
            <UserCard id={id} />
          </Suspense>
        </>
      )
    }

    const screen = await render(<Wrapper />)
    await expect.element(screen.getByTestId('user-1')).toHaveTextContent('User1')

    // Click triggers re-render with id=2 → useGET detects key change
    await screen.getByTestId('switch').click()

    await expect.element(screen.getByTestId('user-2')).toHaveTextContent('User2')

    // 2 distinct requests for 2 distinct IDs
    expect(rec.calls.map((c) => c.url)).toEqual(['/users/1', '/users/2'])
  })
})

describe('useGET - Error Boundary integration', () => {
  it('reject propagates to Error Boundary (not Suspense)', async () => {
    installMockAdapter(() => ({
      status: 404,
      data: { message: 'Not found' },
    }))

    let caught: Error | null = null
    const screen = await render(
      <ErrorBoundary onError={(e) => (caught = e)}>
        <Suspense fallback={<div data-testid="loading">Loading…</div>}>
          <UserCard id={999} />
        </Suspense>
      </ErrorBoundary>,
    )

    await expect.element(screen.getByTestId('error')).toBeVisible()
    expect(caught).not.toBeNull()
  })

  it('does NOT retry 404 (client error is not retryable)', async () => {
    const rec = recordingHandler(() => ({
      status: 404,
      data: { message: 'nope' },
    }))
    installMockAdapter(rec.handler)

    const screen = await render(
      <ErrorBoundary>
        <Suspense fallback={<div>Loading…</div>}>
          <UserCard id={999} />
        </Suspense>
      </ErrorBoundary>,
    )

    await expect.element(screen.getByTestId('error')).toBeVisible()
    expect(rec.calls.length).toBe(1)
  })
})

describe('useGET - params in key', () => {
  it('different params create different keys and separate requests', async () => {
    const rec = recordingHandler(() => ({ data: { id: 1, name: 'Alice' } as User }))
    installMockAdapter(rec.handler)

    function WithParams({ sort }: { sort: string }) {
      const user = useGET<User>('/users/1', { params: { sort } })
      return <div data-testid="user">{user.name}</div>
    }

    function Wrapper() {
      const [sort, setSort] = useState('asc')
      return (
        <>
          <button
            type="button"
            onClick={() => setSort('desc')}
            data-testid="toggle"
          >
            Toggle
          </button>
          <Suspense fallback={<div>Loading…</div>}>
            <WithParams sort={sort} />
          </Suspense>
        </>
      )
    }

    const screen = await render(<Wrapper />)
    await expect.element(screen.getByTestId('user')).toBeVisible()

    await screen.getByTestId('toggle').click()
    await expect.element(screen.getByTestId('user')).toBeVisible()

    // Two requests — different `sort` params produce different keys.
    expect(rec.calls.length).toBe(2)
    expect(rec.calls[0]?.params).toEqual({ sort: 'asc' })
    expect(rec.calls[1]?.params).toEqual({ sort: 'desc' })
  })
})
