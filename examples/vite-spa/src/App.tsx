/**
 * Demo app with three sections, each showing a different aspect of the lib:
 *
 *   1. Basic Suspense + Error Boundary with `useGET`
 *   2. URL changes trigger new requests + abort the old (click Prev/Next)
 *   3. Optimistic update with `useOptimistic` + `usePOST`
 *
 * The point of the demo is to let you watch the Network tab: on remount,
 * fresh requests fly; on concurrent siblings with the same URL, only one
 * flies (in-flight coalescing). No staleTime or invalidate to configure.
 */
import { Suspense, useState } from 'react'

import { ErrorBoundary } from './ErrorBoundary'
import { OptimisticTodos } from './OptimisticTodos'
import { UserCard } from './UserCard'

export function App() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24, maxWidth: 720 }}>
      <h1>@laststance/use-get</h1>
      <p style={{ color: '#555' }}>
        React 19 <code>use()</code> + axios. No cache by default. Open DevTools
        → Network to watch requests.
      </p>

      <Section title="1. Basic useGET with Suspense + Error Boundary">
        <BasicDemo />
      </Section>

      <Section title="2. URL change triggers new request">
        <UrlChangeDemo />
      </Section>

      <Section title="3. Optimistic update with useOptimistic + usePOST">
        <OptimisticTodos />
      </Section>
    </main>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: 32, padding: 16, border: '1px solid #ddd', borderRadius: 8 }}>
      <h2 style={{ marginTop: 0 }}>{title}</h2>
      {children}
    </section>
  )
}

function BasicDemo() {
  return (
    <ErrorBoundary fallback={(e) => <p style={{ color: 'crimson' }}>Error: {e.message}</p>}>
      <Suspense fallback={<p>Loading user…</p>}>
        <UserCard id={1} />
      </Suspense>
    </ErrorBoundary>
  )
}

function UrlChangeDemo() {
  const [id, setId] = useState(1)
  return (
    <>
      <div style={{ marginBottom: 12 }}>
        <button type="button" onClick={() => setId((n) => Math.max(1, n - 1))}>
          ← Prev
        </button>{' '}
        <button type="button" onClick={() => setId((n) => n + 1)}>
          Next →
        </button>{' '}
        <span>
          id: <strong>{id}</strong>
        </span>
      </div>
      <ErrorBoundary fallback={(e) => <p style={{ color: 'crimson' }}>Error: {e.message}</p>}>
        <Suspense fallback={<p>Loading user {id}…</p>}>
          <UserCard id={id} />
        </Suspense>
      </ErrorBoundary>
    </>
  )
}
