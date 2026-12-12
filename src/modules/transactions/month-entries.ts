import type { CategoryId } from '@/domain/categories'
import { formatMonth, shiftMonth } from '@/lib/format'
import { buildStatement, statementSpendMonth, type StatementView } from '@/modules/cards/statements'
import { chargesInMonth, type Subscription } from '@/modules/expenses/subscription-types'
import { BILLS_HREF } from '@/modules/expenses/types'
import type { MonthRow } from '@/modules/expenses/useBills'
import { accountLabel, isCard, type Account } from '@/modules/finance/types'
import type { Statement, Transaction } from './types'

/** One line of a month: a transaction, or (until they become transactions) a bill, a subscription charge or the part of a statement with no transactions. */
export interface Entry {
  key: string
  kind: Transaction['kind']
  date: string
  description: string
  /** The account, card or payment method it went through */
  origin: string
  accountId?: string
  /** null: the unitemized part of a statement */
  category: CategoryId | null
  /** In cents, always positive */
  amount: number
  /** Set on transactions, which can be edited in place */
  transaction?: Transaction
  /** Where the others are managed */
  href?: string
  /** e.g. "3/10" or "estimado" */
  note?: string
  estimated?: boolean
  /** The unitemized part of a statement: it has no real date */
  undated?: boolean
}

export interface MonthSources {
  transactions: Transaction[]
  /** Every account, cards included, to name where money went */
  accounts: Account[]
  /** The month's bills */
  billRows: MonthRow[]
  /** Every subscription, cancelled ones included */
  subscriptions: Subscription[]
  /** Statements of every card in the month and the two after it, see `statementsAround` */
  statements: StatementView[]
}

/** The statements of each card due in `month` and the two months after: the ones whose spending may fall in `month`. */
export function statementsAround(
  cards: Account[],
  month: string,
  transactions: Transaction[],
  records: Statement[],
  subscriptions: Subscription[],
  todayIso: string,
): StatementView[] {
  return cards.flatMap((card) =>
    [month, shiftMonth(month, 1), shiftMonth(month, 2)].map((m) => buildStatement(card, m, transactions, records, subscriptions, todayIso)),
  )
}

/**
 * Everything that came in or went out in a month: transactions dated in it, bills due in it,
 * subscriptions charged in it, and the part of card statements not covered by transactions,
 * in the month most of that statement was spent.
 */
export function monthEntries(month: string, sources: MonthSources): Entry[] {
  const names = new Map(sources.accounts.map((a) => [a.id, accountName(a)]))
  const entries: Entry[] = []

  for (const t of sources.transactions) {
    if (!t.date.startsWith(month)) continue
    entries.push({
      key: t.id,
      kind: t.kind,
      date: t.date,
      description: t.description,
      origin: names.get(t.accountId) ?? '',
      accountId: t.accountId || undefined,
      category: t.category,
      amount: t.amount,
      transaction: t,
      note: t.installment ? `${t.installment.number}/${t.installment.count}` : undefined,
    })
  }

  for (const row of sources.billRows) {
    entries.push({
      key: `${row.bill.id}-${row.month}`,
      kind: 'expense',
      date: row.dueDate,
      description: row.bill.name,
      origin: 'Conta a pagar',
      category: row.bill.category,
      amount: row.amount,
      href: BILLS_HREF,
      note: row.estimated ? 'estimado' : undefined,
      estimated: row.estimated,
    })
  }

  for (const subscription of sources.subscriptions) {
    for (const date of chargesInMonth(subscription, month)) {
      entries.push({
        key: `${subscription.id}-${date}`,
        kind: 'expense',
        date,
        description: subscription.name,
        origin: (subscription.cardId && names.get(subscription.cardId)) || subscription.paymentMethod || 'Assinatura',
        accountId: subscription.cardId || undefined,
        category: subscription.category,
        amount: subscription.amount,
        href: '#/expenses/subscriptions',
        note: 'assinatura',
      })
    }
  }

  for (const s of sources.statements) {
    if (!s.unitemized || !s.card.card || statementSpendMonth(s.card.card, s.month) !== month) continue
    entries.push({
      key: `${s.card.id}-${s.month}-rest`,
      kind: 'expense',
      date: `${month}-01`,
      description: 'Gastos não detalhados',
      origin: `${names.get(s.card.id)} · fatura de ${formatMonth(s.month, true)}`,
      accountId: s.card.id,
      category: null,
      amount: s.unitemized,
      href: `#/cards/${s.card.id}`,
      undated: true,
    })
  }

  return entries.sort((a, b) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description))
}

/** "Nubank Ultravioleta" for a card, "Nubank · Conta corrente" for an account. */
export function accountName(account: Account): string {
  if (isCard(account)) return account.name || account.institution
  return [account.institution, accountLabel(account)].filter(Boolean).join(' · ')
}

/** Money out minus credits on the same side, and money in. */
export function totals(entries: Entry[]): { spent: number; received: number } {
  let spent = 0
  let received = 0
  for (const e of entries) {
    if (e.kind === 'expense') spent += e.amount
    // A refund lowers spending; other income is money in
    else if (e.category === 'refund') spent -= e.amount
    else received += e.amount
  }
  return { spent, received }
}
