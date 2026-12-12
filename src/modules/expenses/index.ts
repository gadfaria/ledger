import { lazy } from 'react'
import { WalletCardsIcon } from 'lucide-react'
import type { AppModule } from '..'

export const expenses: AppModule = {
  id: 'expenses',
  name: 'Gastos',
  icon: WalletCardsIcon,
  // Downloaded on first visit, to keep it out of the first load.
  Screen: lazy(() => import('./ExpensesScreen').then((m) => ({ default: m.ExpensesScreen }))),
}
