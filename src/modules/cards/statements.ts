import { addMonths, dayOfMonth, monthsBetween, shiftMonth } from '@/lib/format'
import type { Account, CardDetails } from '@/modules/finance/types'
import { FREQUENCIES, linkKey, settledBy, type Recurring } from '@/modules/recurring/types'
import type { PurchaseInput, Statement, Transaction, TransactionInput } from '@/modules/transactions/types'

type Days = Pick<CardDetails, 'dueDay' | 'closingDay'>

/**
 * The statement a purchase falls in, as the month it is due: a purchase on the closing day or later
 * goes to the next one, and a card due on or before its closing day is paid the month after closing.
 * Cards with no closing day count from the due day.
 */
export function firstStatementMonth(card: Days, date: string): string {
  const month = date.slice(0, 7)
  const day = Number(date.slice(8, 10))
  const closing = card.closingDay
  if (!closing) return day < card.dueDay ? month : shiftMonth(month, 1)
  const closes = day < closing ? month : shiftMonth(month, 1)
  return card.dueDay > closing ? closes : shiftMonth(closes, 1)
}

/**
 * The statement a payment made on `date` most likely pays: the last one closed by then. Once that one
 * is paid and past its due date, a payment goes ahead to the open one; before that, a second payment
 * is still taken as part of the closed one, so an open statement is never marked paid by mistake.
 */
export function statementPaidOn(card: Days, date: string, isPaid: (month: string) => boolean = () => false): string {
  const open = firstStatementMonth(card, date)
  const closed = shiftMonth(open, -1)
  return isPaid(closed) && !isPaid(open) && date > dayOfMonth(closed, card.dueDay) ? open : closed
}

/** The day a statement closes (YYYY-MM-DD); its due date when the card has no closing day. */
export function closingDate(card: Days, month: string): string {
  if (!card.closingDay) return dayOfMonth(month, card.dueDay)
  return dayOfMonth(card.dueDay > card.closingDay ? month : shiftMonth(month, -1), card.closingDay)
}

/**
 * The month most of a statement's purchases were made in: it covers the days up to the one before
 * closing (the due day when there is none), so the closing month if that is past mid-month, else the one before.
 */
export function statementSpendMonth(card: Days, month: string): string {
  const closes = closingDate(card, month).slice(0, 7)
  return (card.closingDay || card.dueDay) - 1 >= 15 ? closes : shiftMonth(closes, -1)
}

/** A recurring item's charges that fall in a card's statement, as YYYY-MM-DD. Stops when it ends. */
export function chargesIn(item: Pick<Recurring, 'startDate' | 'frequency' | 'endDate'>, card: Days, month: string): string[] {
  const step = FREQUENCIES[item.frequency].months
  // A charge reaches a statement at most two months later, so start a little before that.
  const start = Math.max(0, Math.floor((monthsBetween(item.startDate.slice(0, 7), month) - 3) / step))
  const charges: string[] = []
  for (let cycle = start; ; cycle += 1) {
    const date = addMonths(item.startDate, cycle * step)
    if (date.slice(0, 7) > month || (item.endDate && date > item.endDate)) return charges
    if (firstStatementMonth(card, date) === month) charges.push(date)
  }
}

/**
 * A purchase as its transactions: one per installment, each in its own statement and dated in its
 * own month. The first installment takes the leftover cents.
 */
export function splitPurchase(input: PurchaseInput, groupId: string): TransactionInput[] {
  const count = Math.max(1, input.count)
  const base = Math.floor(input.amount / count)
  return Array.from({ length: count }, (_, i) => ({
    kind: input.kind,
    amount: i === 0 ? input.amount - base * (count - 1) : base,
    date: addMonths(input.date, i),
    description: input.description,
    category: input.category,
    accountId: input.accountId,
    statementMonth: input.firstStatement ? shiftMonth(input.firstStatement, i) : undefined,
    toAccountId: input.toAccountId,
    paysStatement: input.paysStatement,
    installment: count > 1 ? { number: i + 1, count, groupId, purchaseDate: input.date } : undefined,
    notes: input.notes,
  }))
}

export type StatementStatus = 'open' | 'closed' | 'paid' | 'overdue'

export const STATEMENT_STATUS_LABELS: Record<StatementStatus, string> = {
  open: 'Aberta',
  closed: 'Fechada',
  paid: 'Paga',
  overdue: 'Atrasada',
}

/** A card statement with everything in it. */
export interface StatementView {
  card: Account
  /** YYYY-MM it is due */
  month: string
  dueDate: string
  closingDate: string
  record: Statement | undefined
  /** YYYY-MM-DD it was paid, empty while unpaid: marked on the statement, or the transfer that pays it */
  paidAt: string
  /** The transfer that paid it, when entered */
  payment?: Transaction
  transactions: Transaction[]
  /** Recurring expenses charged to the card in this statement with no transaction entered for them */
  charges: { item: Recurring; date: string }[]
  /** Purchases and charges minus credits, in cents */
  itemized: number
  /** The bank's total when entered, otherwise `itemized` */
  amount: number
  /** What the entered total has beyond its transactions (never negative) */
  unitemized: number
  status: StatementStatus
}

/** A transfer that pays a card's statement. */
export function isPaymentOf(t: Transaction, cardId: string, month: string): boolean {
  return t.kind === 'transfer' && !t.deleted && t.toAccountId === cardId && t.paysStatement === month
}

const purchaseDate = (t: Transaction) => t.installment?.purchaseDate ?? t.date

/** Builds a card's statement for a month from its transactions, stored record and recurring expenses. */
export function buildStatement(
  card: Account,
  month: string,
  transactions: Transaction[],
  records: Statement[],
  recurring: Recurring[],
  todayIso: string,
): StatementView {
  const days = card.card ?? { dueDay: 1, closingDay: 0 }
  const items = transactions
    .filter((t) => t.accountId === card.id && t.statementMonth === month)
    // Newest purchase first, as the bank lists them: installments by the day they were bought
    .sort((a, b) => purchaseDate(b).localeCompare(purchaseDate(a)) || a.description.localeCompare(b.description))
  // A charge with a transaction entered for it is counted through that transaction
  const settled = settledBy(transactions)
  const charges = recurring
    .filter((r) => r.accountId === card.id && r.kind === 'expense' && !r.deleted)
    .flatMap((item) => chargesIn(item, days, month).map((date) => ({ item, date })))
    .filter(({ item, date }) => !settled.has(linkKey(item.id, date)))
  const itemized =
    items.reduce((sum, t) => sum + (t.kind === 'income' ? -t.amount : t.amount), 0) + charges.reduce((sum, c) => sum + c.item.amount, 0)
  const record = records
    .filter((r) => r.cardId === card.id && r.month === month)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  const amount = record?.amount || itemized
  const dueDate = dayOfMonth(month, days.dueDay)
  const closes = closingDate(days, month)
  const payment = transactions.find((t) => isPaymentOf(t, card.id, month))
  const paidAt = record?.paidAt || payment?.date || ''
  const status: StatementStatus = paidAt ? 'paid' : dueDate < todayIso ? 'overdue' : closes <= todayIso ? 'closed' : 'open'
  return {
    card,
    month,
    dueDate,
    closingDate: closes,
    record,
    paidAt,
    payment,
    transactions: items,
    charges,
    itemized,
    amount,
    unitemized: Math.max(0, amount - itemized),
    status,
  }
}
