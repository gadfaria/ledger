import { useCallback, useMemo, type ReactNode } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/context'
import { SessionExpiredError } from '@/auth/google'
import { MockDrive } from '@/mock/mock-drive'
import { MOCK } from '@/mock/enabled'
import { StoreContext } from './context'
import { DriveClient, DriveError } from './drive'
import { Store } from './store'

export function StoreProvider({ children }: { children: ReactNode }) {
  const { getAccessToken, markExpired } = useAuth()
  const store = useMemo(() => new Store(MOCK ? new MockDrive() : new DriveClient(getAccessToken)), [getAccessToken])

  const reportError = useCallback(
    (err: unknown) => {
      if (err instanceof SessionExpiredError) return
      if (err instanceof DriveError && err.status === 401) {
        markExpired()
        return
      }
      console.error(err)
      toast.error('Não foi possível falar com o Google Drive.', {
        description: err instanceof Error ? err.message : String(err),
      })
    },
    [markExpired],
  )

  const value = useMemo(() => ({ store, reportError }), [store, reportError])

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}
