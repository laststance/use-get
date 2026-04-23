/**
 * Smoke tests — confirm mock adapter plumbing works before we exercise the
 * React integration in useGET.browser.test.tsx / mutations.browser.test.tsx.
 *
 * Kept narrow on purpose: anything React/Suspense-shaped lives in the real
 * test files.
 */
import { describe, expect, it } from 'vitest'

import { client } from '../src/client'

import { installMockAdapter } from './helpers/mockAdapter'

describe('debug: mock adapter plumbing', () => {
  it('client.get returns the mock data on 200', async () => {
    installMockAdapter(() => ({ data: { id: 1, name: 'Alice' } }))
    const response = await client.get('/users/1')
    expect(response.status).toBe(200)
    expect(response.data).toEqual({ id: 1, name: 'Alice' })
  })

  it('client.get throws AxiosError with .response on 404', async () => {
    installMockAdapter(() => ({ status: 404, data: { error: 'not found' } }))
    await expect(client.get('/users/999')).rejects.toMatchObject({
      isAxiosError: true,
      response: { status: 404 },
    })
  })
})
