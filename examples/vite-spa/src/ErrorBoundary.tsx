/**
 * Minimal class-based ErrorBoundary. React 19 still requires a class for
 * this (no hook equivalent). The `fallback` is a render prop so callers can
 * use the error object to customize the UI.
 */
import { Component, type ReactNode } from 'react'

interface Props {
  fallback: (error: Error) => ReactNode
  children: ReactNode
}

interface State {
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  override render() {
    if (this.state.error) return this.props.fallback(this.state.error)
    return this.props.children
  }
}
