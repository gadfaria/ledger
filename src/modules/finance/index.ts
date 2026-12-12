import { lazy } from 'react'
import { LandmarkIcon } from 'lucide-react'
import type { AppModule } from '..'

export const finance: AppModule = {
  id: 'finance',
  name: 'Patrimônio',
  icon: LandmarkIcon,
  // Downloaded on first visit, to keep it out of the first load.
  Screen: lazy(() => import('./FinanceScreen').then((m) => ({ default: m.FinanceScreen }))),
}
