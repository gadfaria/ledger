import type { CategoryId } from '@/domain/categories'
import { formatMonth, shiftMonth } from '@/lib/format'
import { buildStatement, statementSpendMonth, type StatementView } from '@/modules/cards/statements'
import { accountName, type Account } from '@/modules/finance/types'
import { linkKey, occurrenceIn, RECURRING_HREF, settledBy, type Recurring } from '@/modules/recurring/types'
import type { Statement, Transaction } from './types'

/** What a transfer's side is called when it is an account not tracked here. */
export const OTHER_ACCOUNT = 'Outra conta'

/** One line of a month: a transaction, a recurring item's occurrence with nothing entered yet, or the part of a statement with no transactions. */
export interface Entry {
  key: string
  kind: Transaction['kind']
  date: string
  description: string
  /** The account, card or payment method it went through; "From → To" on transfers */
  origin: string
  accountId?: string
  /** Transfers: the account it went to */
  toAccountId?: string
  /** null: the unitemized part of a statement, or a transfer */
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
  /** Every recurring item, ended ones included */
  recurring: Recurring[]
  /** Statements of every card in the month and the two after it, see `statementsAround` */
  statements: StatementView[]
}

/** The statements of each card due in `month` and the two months after: the ones whose spending may fall in `month`. */
export function statementsAround(
  cards: Account[],
  month: string,
  transactions: Transaction[],
  records: Statement[],
  recurring: Recurring[],
  todayIso: string,
): StatementView[] {
  return cards.flatMap((card) =>
    [month, shiftMonth(month, 1), shiftMonth(month, 2)].map((m) => buildStatement(card, m, transactions, records, recurring, todayIso)),
  )
}

/**
 * Everything that came in or went out in a month: transactions dated in it, recurring items due in it
 * with no transaction entered for them, and the part of card statements not covered by transactions,
 * in the month most of that statement was spent.
 */
export function monthEntries(month: string, sources: MonthSources): Entry[] {
  const names = new Map(sources.accounts.map((a) => [a.id, accountName(a)]))
  const entries: Entry[] = []

  for (const t of sources.transactions) {
    if (!t.date.startsWith(month)) continue
    const pending = t.pending ? (t.kind === 'income' ? 'a receber' : 'a pagar') : undefined
    const transfer = t.kind === 'transfer'
    const name = (id: string | undefined) => (id && names.get(id)) || (transfer ? OTHER_ACCOUNT : '')
    entries.push({
      key: t.id,
      kind: t.kind,
      date: t.date,
      description: t.description,
      origin: transfer ? `${name(t.accountId)} → ${name(t.toAccountId)}` : name(t.accountId),
      accountId: t.accountId || undefined,
      toAccountId: (transfer && t.toAccountId) || undefined,
      category: transfer ? null : t.category,
      amount: t.amount,
      transaction: t,
      note: [t.installment && `${t.installment.number}/${t.installment.count}`, pending].filter(Boolean).join(' · ') || undefined,
    })
  }

  const settled = settledBy(sources.transactions)
  for (const item of sources.recurring) {
    const date = occurrenceIn(item, month)
    if (!date || settled.has(linkKey(item.id, date))) continue
    entries.push({
      key: linkKey(item.id, date),
      kind: item.kind,
      date,
      description: item.name,
      origin: (item.accountId && names.get(item.accountId)) || 'Recorrente',
      accountId: item.accountId || undefined,
      category: item.category,
      amount: item.amount,
      href: RECURRING_HREF,
      note: item.variable ? 'estimado' : 'recorrente',
      estimated: item.variable,
    })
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

/** Money out minus credits on the same side, and money in. Transfers are neither. */
export function totals(entries: Entry[]): { spent: number; received: number } {
  let spent = 0
  let received = 0
  for (const e of entries) {
    if (e.kind === 'transfer') continue
    if (e.kind === 'expense') spent += e.amount
    // A refund lowers spending; other income is money in
    else if (e.category === 'refund') spent -= e.amount
    else received += e.amount
  }
  return { spent, received }
}
