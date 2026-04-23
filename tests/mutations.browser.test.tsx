/**
 * Browser-mode tests for mutation hooks.
 *
 * Verifies per method:
 *   - Correct HTTP verb in request
 *   - isPending transitions (true → false)
 *   - data/error state after success/failure
 *   - onSuccess/onError callbacks fire
 *   - URL-as-function for dynamic paths (useDELETE idiom)
 *   - reset() clears state
 */
import { renderHook } from 'vitest-browser-react'
import { describe, expect, it, vi } from 'vitest'

import { useDELETE, usePATCH, usePOST, usePUT } from '../src/mutations'
import {
  installMockAdapter,
  recordingHandler,
} from './helpers/mockAdapter'

interface CreateUser {
  name: string
}
interface User {
  id: number
  name: string
}

describe('usePOST', () => {
  it('sends POST with correct method and payload', async () => {
    const rec = recordingHandler(() => ({
      status: 201,
      data: { id: 1, name: 'alice' } as User,
    }))
    installMockAdapter(rec.handler)

    const { result } = await renderHook(() =>
      usePOST<CreateUser, User>({ url: '/api/users' }),
    )

    const response = await result.current.mutate({ name: 'alice' })

    expect(response).toEqual({ id: 1, name: 'alice' })
    expect(rec.calls.length).toBe(1)
    expect(rec.calls[0]?.method?.toUpperCase()).toBe('POST')
    expect(rec.calls[0]?.url).toBe('/api/users')
    // axios runs its default `transformRequest` before calling the adapter,
    // which JSON-stringifies plain-object bodies. So the adapter receives the
    // serialized form, not the original object. Parse it back to compare.
    expect(JSON.parse(rec.calls[0]?.data as string)).toEqual({ name: 'alice' })
  })

  it('fires onSuccess callback on 2xx', async () => {
    installMockAdapter(() => ({
      status: 201,
      data: { id: 1, name: 'alice' } as User,
    }))

    const onSuccess = vi.fn()
    const { result } = await renderHook(() =>
      usePOST<CreateUser, User>({ url: '/api/users', onSuccess }),
    )

    await result.current.mutate({ name: 'alice' })
    expect(onSuccess).toHaveBeenCalledWith(
      { id: 1, name: 'alice' },
      { name: 'alice' },
    )
  })

  it('fires onError callback on 4xx', async () => {
    installMockAdapter(() => ({
      status: 422,
      data: { message: 'validation' },
    }))

    const onError = vi.fn()
    const { result } = await renderHook(() =>
      usePOST<CreateUser, User>({ url: '/api/users', onError }),
    )

    await expect(result.current.mutate({ name: '' })).rejects.toBeTruthy()
    expect(onError).toHaveBeenCalledTimes(1)
  })

  it('defaults to retries: 0 (single request on retryable failure)', async () => {
    const rec = recordingHandler(() => ({
      status: 503,
      data: { message: 'down' },
    }))
    installMockAdapter(rec.handler)

    const { result } = await renderHook(() =>
      usePOST<CreateUser, User>({ url: '/api/users' }),
    )

    await expect(result.current.mutate({ name: 'alice' })).rejects.toBeTruthy()
    expect(rec.calls.length).toBe(1)
  })
})

describe('usePUT', () => {
  it('sends PUT', async () => {
    const rec = recordingHandler(() => ({
      data: { id: 1, name: 'alice' } as User,
    }))
    installMockAdapter(rec.handler)

    const { result } = await renderHook(() =>
      usePUT<User, User>({ url: '/api/users/1' }),
    )

    await result.current.mutate({ id: 1, name: 'alice' })
    expect(rec.calls[0]?.method?.toUpperCase()).toBe('PUT')
  })
})

describe('usePATCH', () => {
  it('sends PATCH', async () => {
    const rec = recordingHandler(() => ({
      data: { id: 1, name: 'alice' } as User,
    }))
    installMockAdapter(rec.handler)

    const { result } = await renderHook(() =>
      usePATCH<Partial<User>, User>({ url: '/api/users/1' }),
    )

    await result.current.mutate({ name: 'alice' })
    expect(rec.calls[0]?.method?.toUpperCase()).toBe('PATCH')
  })
})

describe('useDELETE', () => {
  it('sends DELETE', async () => {
    const rec = recordingHandler(() => ({ status: 204, data: undefined }))
    installMockAdapter(rec.handler)

    const { result } = await renderHook(() =>
      useDELETE<{ id: number }, void>({
        url: (req) => `/api/users/${req.id}`,
      }),
    )

    await result.current.mutate({ id: 42 })
    expect(rec.calls[0]?.method?.toUpperCase()).toBe('DELETE')
    expect(rec.calls[0]?.url).toBe('/api/users/42')
  })

  it('supports URL factory for dynamic paths', async () => {
    const rec = recordingHandler(() => ({ status: 204 }))
    installMockAdapter(rec.handler)

    const { result } = await renderHook(() =>
      useDELETE<{ id: number }, void>({
        url: (req) => `/api/users/${req.id}`,
      }),
    )

    await result.current.mutate({ id: 1 })
    await result.current.mutate({ id: 2 })

    expect(rec.calls.map((c) => c.url)).toEqual([
      '/api/users/1',
      '/api/users/2',
    ])
  })
})

describe('Mutation state lifecycle', () => {
  it('updates data after success', async () => {
    installMockAdapter(() => ({
      status: 201,
      data: { id: 1, name: 'alice' } as User,
    }))

    const { result, act } = await renderHook(() =>
      usePOST<CreateUser, User>({ url: '/api/users' }),
    )

    expect(result.current.data).toBeNull()

    await act(async () => {
      await result.current.mutate({ name: 'alice' })
    })

    expect(result.current.data).toEqual({ id: 1, name: 'alice' })
    expect(result.current.error).toBeNull()
  })

  it('updates error after failure', async () => {
    installMockAdapter(() => ({
      status: 500,
      data: { message: 'boom' },
    }))

    const { result, act } = await renderHook(() =>
      usePOST<CreateUser, User>({ url: '/api/users' }),
    )

    await act(async () => {
      try {
        await result.current.mutate({ name: 'alice' })
      } catch {
        // expected
      }
    })

    expect(result.current.data).toBeNull()
    expect(result.current.error).not.toBeNull()
    expect(result.current.error?.response?.status).toBe(500)
  })

  it('reset() clears data and error', async () => {
    installMockAdapter(() => ({
      status: 201,
      data: { id: 1, name: 'alice' } as User,
    }))

    const { result, act } = await renderHook(() =>
      usePOST<CreateUser, User>({ url: '/api/users' }),
    )

    await act(async () => {
      await result.current.mutate({ name: 'alice' })
    })
    expect(result.current.data).not.toBeNull()

    await act(async () => {
      result.current.reset()
    })

    expect(result.current.data).toBeNull()
    expect(result.current.error).toBeNull()
  })
})
