import { addMonths, dayOfMonth, shiftMonth } from '@/lib/format'
import type { Subscription } from '@/modules/expenses/subscription-types'
import { CYCLES } from '@/modules/expenses/subscription-types'
import type { Account, CardDetails } from '@/modules/finance/types'
import type { PurchaseInput, Statement, Transaction, TransactionInput } from '@/modules/transactions/types'

type Days = Pick<CardDetails, 'dueDay' | 'closingDay'>

export function monthsBetween(from: string, to: string): number {
  const [fy, fm] = from.split('-').map(Number)
  const [ty, tm] = to.split('-').map(Number)
  return (ty - fy) * 12 + (tm - fm)
}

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

/** A subscription's charges that fall in a card's statement, as YYYY-MM-DD. Stops at its cancellation. */
export function chargesIn(subscription: Pick<Subscription, 'startDate' | 'cycle' | 'cancelledAt'>, card: Days, month: string): string[] {
  const step = CYCLES[subscription.cycle].months
  // A charge reaches a statement at most two months later, so start a little before that.
  const start = Math.max(0, Math.floor((monthsBetween(subscription.startDate.slice(0, 7), month) - 3) / step))
  const charges: string[] = []
  for (let cycle = start; ; cycle += 1) {
    const date = addMonths(subscription.startDate, cycle * step)
    if (date.slice(0, 7) > month || (subscription.cancelledAt && date > subscription.cancelledAt)) return charges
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
  transactions: Transaction[]
  /** Subscriptions charged to the card in this statement (not imported as transactions) */
  charges: { subscription: Subscription; date: string }[]
  /** Purchases and charges minus credits, in cents */
  itemized: number
  /** The bank's total when entered, otherwise `itemized` */
  amount: number
  /** What the entered total has beyond its transactions (never negative) */
  unitemized: number
  status: StatementStatus
}

const purchaseDate = (t: Transaction) => t.installment?.purchaseDate ?? t.date

/** Builds a card's statement for a month from its transactions, stored record and subscriptions. */
export function buildStatement(
  card: Account,
  month: string,
  transactions: Transaction[],
  records: Statement[],
  subscriptions: Subscription[],
  todayIso: string,
): StatementView {
  const days = card.card ?? { dueDay: 1, closingDay: 0 }
  const items = transactions
    .filter((t) => t.accountId === card.id && t.statementMonth === month)
    // Newest purchase first, as the bank lists them: installments by the day they were bought
    .sort((a, b) => purchaseDate(b).localeCompare(purchaseDate(a)) || a.description.localeCompare(b.description))
  const charges = subscriptions
    .filter((s) => s.cardId === card.id && !s.deleted)
    .flatMap((subscription) => chargesIn(subscription, days, month).map((date) => ({ subscription, date })))
  const itemized =
    items.reduce((sum, t) => sum + (t.kind === 'income' ? -t.amount : t.amount), 0) + charges.reduce((sum, c) => sum + c.subscription.amount, 0)
  const record = records
    .filter((r) => r.cardId === card.id && r.month === month)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  const amount = record?.amount || itemized
  const dueDate = dayOfMonth(month, days.dueDay)
  const closes = closingDate(days, month)
  const status: StatementStatus = record?.paidAt ? 'paid' : dueDate < todayIso ? 'overdue' : closes <= todayIso ? 'closed' : 'open'
  return {
    card,
    month,
    dueDate,
    closingDate: closes,
    record,
    transactions: items,
    charges,
    itemized,
    amount,
    unitemized: Math.max(0, amount - itemized),
    status,
  }
}
