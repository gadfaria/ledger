import { firstStatementMonth } from '@/modules/cards/statements'
import { isCard, type Account } from '@/modules/finance/types'
import type { TransactionInput } from '@/modules/transactions/types'
import type { Occurrence } from './types'

/** What is entered for an occurrence. */
export interface OccurrenceValues {
  amount: number
  /** Paid (or received); false keeps it pending, with its amount and files */
  done: boolean
  /** YYYY-MM-DD it was paid, when done */
  paidAt: string
  notes: string
}

/**
 * The transaction that settles an occurrence. A pending one sits on its due date; one on a card
 * goes on the statement its charge date falls in. An existing transaction keeps its account,
 * description and category, which may have been changed in Lançamentos.
 */
export function settlement(occurrence: Occurrence, values: OccurrenceValues, accounts: Account[]): TransactionInput {
  const { item, transaction } = occurrence
  const account = accounts.find((a) => a.id === (transaction ? transaction.accountId : item.accountId))
  const card = account && isCard(account) ? account.card : undefined
  return {
    kind: item.kind,
    amount: values.amount,
    date: card || !values.done ? occurrence.date : values.paidAt,
    description: transaction?.description ?? item.name,
    category: transaction?.category ?? item.category,
    accountId: account?.id ?? '',
    statementMonth: card ? firstStatementMonth(card, occurrence.date) : undefined,
    recurring: { id: item.id, date: occurrence.date },
    pending: card || values.done ? undefined : true,
    notes: values.notes,
  }
}
