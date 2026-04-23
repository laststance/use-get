/**
 * Entry point. Configures the axios client once at startup (never re-run)
 * and mounts the app.
 */
import { configureClient } from '@laststance/use-get'
import React from 'react'
import ReactDOM from 'react-dom/client'

import { App } from './App'

configureClient({
  baseURL: '/api',
  timeout: 10_000,
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
