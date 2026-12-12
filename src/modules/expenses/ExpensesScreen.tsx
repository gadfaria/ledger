import type { ModuleScreenProps } from '..'
import { BillsScreen } from './BillsScreen'
import { SubscriptionsScreen } from './SubscriptionsScreen'

/** Contas a pagar (#/expenses) and Assinaturas (#/expenses/subscriptions). */
export function ExpensesScreen({ path }: ModuleScreenProps) {
  return path[0] === 'subscriptions' ? <SubscriptionsScreen /> : <BillsScreen />
}
