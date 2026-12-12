import { createContext, useContext } from 'react'
import type { Store } from './store'

export interface StoreContextValue {
  store: Store
  /** Routes an error to the right place: session errors to re-login, the rest to a toast. */
  reportError: (err: unknown) => void
}

export const StoreContext = createContext<StoreContextValue | null>(null)

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used inside <StoreProvider>')
  return ctx
}
