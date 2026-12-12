import { lazy } from 'react'
import { ReceiptTextIcon } from 'lucide-react'
import type { AppModule } from '..'

export const transactions: AppModule = {
  id: 'transactions',
  name: 'Lançamentos',
  icon: ReceiptTextIcon,
  Screen: lazy(() => import('./TransactionsScreen').then((m) => ({ default: m.TransactionsScreen }))),
}
