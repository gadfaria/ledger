import type { Session } from '@/auth/google'

/** Demo mode (`npm run dev:mock`): no Google sign-in, data in the browser, seeded with examples. */
export const MOCK = import.meta.env.VITE_MOCK === '1'

export const MOCK_SESSION: Session = {
  accessToken: 'mock',
  expiresAt: Number.MAX_SAFE_INTEGER,
  email: 'demo@ledger.local',
  name: 'Modo demonstração',
}
