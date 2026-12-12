import { lazy } from 'react'
import { ReceiptIcon } from 'lucide-react'
import type { AppModule } from '..'

export const expenses: AppModule = {
  id: 'expenses',
  name: 'Contas a pagar',
  icon: ReceiptIcon,
  // Downloaded on first visit, to keep it out of the first load.
  Screen: lazy(() => import('./ExpensesScreen').then((m) => ({ default: m.ExpensesScreen }))),
}
