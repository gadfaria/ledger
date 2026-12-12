import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { MOCK, MOCK_SESSION } from '@/mock/enabled'
import { AuthContext } from './context'
import {
  clearSession,
  isExpired,
  isStandalone,
  loadSession,
  revokeSession,
  SessionExpiredError,
  signIn as googleSignIn,
  signInWithRedirect,
  type Session,
} from './google'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSessionState] = useState(() => (MOCK ? MOCK_SESSION : loadSession()))
  const [expired, setExpired] = useState(() => (session ? isExpired(session) : false))
  // Mirrors `session` so getAccessToken stays stable and never reads a stale value.
  const sessionRef = useRef<Session | null>(session)

  const setSession = useCallback((next: Session | null) => {
    sessionRef.current = next
    setSessionState(next)
  }, [])

  const signIn = useCallback(async () => {
    if (MOCK) {
      setSession(MOCK_SESSION)
      setExpired(false)
      return
    }
    if (isStandalone()) {
      // The page leaves for Google; the session is picked up on return (see completeRedirectSignIn).
      signInWithRedirect(sessionRef.current?.email)
      return new Promise<void>(() => {})
    }
    setSession(await googleSignIn(sessionRef.current?.email))
    setExpired(false)
  }, [setSession])

  const signOut = useCallback(() => {
    if (sessionRef.current && !MOCK) revokeSession(sessionRef.current)
    clearSession()
    setSession(null)
    setExpired(false)
  }, [setSession])

  const markExpired = useCallback(() => setExpired(true), [])

  const getAccessToken = useCallback(async () => {
    const current = sessionRef.current
    if (!current || isExpired(current)) {
      setExpired(true)
      throw new SessionExpiredError()
    }
    return current.accessToken
  }, [])

  const value = useMemo(
    () => ({ session, expired, signIn, signOut, markExpired, getAccessToken }),
    [session, expired, signIn, signOut, markExpired, getAccessToken],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
