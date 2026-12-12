import type { ModuleScreenProps } from '..'
import { SubscriptionsScreen } from './SubscriptionsScreen'
import { BillsScreen } from './BillsScreen'

/** Gastos: the month summary (#/expenses), cards, subscriptions and bills, each its own entry in the top bar. */
export function ExpensesScreen({ path }: ModuleScreenProps) {
  if (path[0] === 'subscriptions') return <SubscriptionsScreen />
  return <BillsScreen view={path[0] === 'cards' ? 'cards' : path[0] === 'list' ? 'bills' : 'summary'} />
}
