/**
 * Optimistic updates are NOT part of this library. They're a React 19
 * primitive (`useOptimistic`) that you compose yourself. The point of this
 * demo: show that you don't need a caching library to do optimistic UI —
 * the optimistic state lives in a React hook, the mutation lives in
 * `usePOST`, and you can see how they compose in ~30 LOC.
 *
 * Flow:
 *   1. User types + clicks Add
 *   2. `addOptimistic(title)` immediately renders the new item
 *   3. `mutate({ title, ... })` fires the POST
 *   4. If it succeeds, the optimistic entry rolls over to committed
 *   5. If it fails, React discards the optimistic update and we surface the
 *      error to a banner
 *
 * For a "no cache" lib, there's also no cache to invalidate afterwards —
 * the next mount of this component will fetch a fresh list.
 */
import { useGET, usePOST } from '@laststance/use-get'
import { Suspense, useOptimistic, useState, useTransition } from 'react'

import { ErrorBoundary } from './ErrorBoundary'

interface Todo {
  userId: number
  id: number
  title: string
  completed: boolean
}

export function OptimisticTodos() {
  return (
    <ErrorBoundary fallback={(e) => <p style={{ color: 'crimson' }}>Error: {e.message}</p>}>
      <Suspense fallback={<p>Loading todos…</p>}>
        <TodoList />
      </Suspense>
    </ErrorBoundary>
  )
}

function TodoList() {
  // Grab the first 5 todos from JSONPlaceholder to keep the UI compact.
  const todos = useGET<Todo[]>('/todos', { params: { _limit: 5 } })

  const [optimistic, addOptimistic] = useOptimistic(
    todos,
    (state: Todo[], next: Todo) => [...state, next],
  )

  const { mutate } = usePOST<Partial<Todo>, Todo>({ url: '/todos' })
  const [title, setTitle] = useState('')
  const [isPending, startTransition] = useTransition()

  function add() {
    if (!title.trim()) return
    const t = title
    setTitle('')
    // useOptimistic must be called inside a transition so React can defer
    // the real update and still render the optimistic one synchronously.
    startTransition(async () => {
      // Render-side optimistic entry with a negative id so we don't collide
      // with server-assigned ids (JSONPlaceholder always returns id: 201).
      addOptimistic({
        userId: 1,
        id: -Date.now(),
        title: t,
        completed: false,
      })
      await mutate({ title: t, userId: 1, completed: false })
    })
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="What needs doing?"
          style={{ flex: 1, padding: '4px 8px' }}
        />
        <button type="button" onClick={add} disabled={isPending}>
          Add
        </button>
      </div>
      <ul style={{ margin: 0, paddingLeft: 20 }}>
        {optimistic.map((t) => (
          <li
            key={t.id}
            style={{
              // Visually mark still-pending items so the user can see the
              // optimistic update in flight.
              opacity: t.id < 0 ? 0.6 : 1,
            }}
          >
            {t.title}
            {t.id < 0 && <em style={{ color: '#888' }}> (saving…)</em>}
          </li>
        ))}
      </ul>
    </div>
  )
}
