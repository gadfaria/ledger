import type { CategoryId } from '@/domain/categories'
import type { Syncable } from '@/domain/types'
import { addMonths, monthsBetween, parseDate, shiftMonth } from '@/lib/format'
import type { Transaction, TransactionKind } from '@/modules/transactions/types'

export const RECURRING_HREF = '#/recurring'

/** How often it repeats, and how many months apart. */
export const FREQUENCIES = {
  monthly: { label: 'Mensal', months: 1 },
  bimonthly: { label: 'Bimestral', months: 2 },
  quarterly: { label: 'Trimestral', months: 3 },
  semiannual: { label: 'Semestral', months: 6 },
  yearly: { label: 'Anual', months: 12 },
} as const

export type Frequency = keyof typeof FREQUENCIES

/** Money that comes in or goes out on a schedule: rent, electricity, Netflix, salary. */
export interface Recurring extends Syncable {
  kind: TransactionKind
  name: string
  category: CategoryId
  /** Per occurrence, in cents; the expected value when `variable` */
  amount: number
  /** Changes every time (electricity, water): shown as estimated until the real amount is entered */
  variable: boolean
  frequency: Frequency
  /** First occurrence, YYYY-MM-DD. Later ones repeat every `frequency` from it, the day clamped in short months. */
  startDate: string
  /** YYYY-MM-DD after which it no longer happens (ended or cancelled), empty while active */
  endDate: string
  /** The account it goes through, or empty. On a card it falls on the card's statements and needs no payment of its own. */
  accountId: string
  /** Where to manage or cancel it */
  url: string
  notes: string
}

export type RecurringData = {
  recurring: Recurring[]
}

export type RecurringInput = Omit<Recurring, keyof Syncable | 'endDate'>

type Schedule = Pick<Recurring, 'startDate' | 'frequency' | 'endDate'>

/** Its occurrence in a YYYY-MM month (at most one, as nothing repeats more than monthly), or null. */
export function occurrenceIn(item: Schedule, month: string): string | null {
  const step = FREQUENCIES[item.frequency].months
  const offset = monthsBetween(item.startDate.slice(0, 7), month)
  if (offset < 0 || offset % step !== 0) return null
  // Always counted from the start date, so the 31st clamps per month instead of drifting
  const date = addMonths(item.startDate, offset)
  return item.endDate && date > item.endDate ? null : date
}

/** The first occurrence on or after `from` (YYYY-MM-DD), or null once it has ended. */
export function nextOccurrence(item: Schedule, from: string): string | null {
  const step = FREQUENCIES[item.frequency].months
  if (item.startDate >= from) return item.endDate && item.startDate > item.endDate ? null : item.startDate
  let cycles = Math.max(0, Math.floor(monthsBetween(item.startDate.slice(0, 7), from.slice(0, 7)) / step) - 1)
  let date = addMonths(item.startDate, cycles * step)
  while (date < from) {
    cycles += 1
    date = addMonths(item.startDate, cycles * step)
  }
  return item.endDate && date > item.endDate ? null : date
}

/** Its last `count` occurrences up to a YYYY-MM month (included), oldest first. */
export function occurrencesUpTo(item: Schedule, month: string, count: number): string[] {
  const dates: string[] = []
  const first = item.startDate.slice(0, 7)
  for (let m = month; m >= first && dates.length < count; m = shiftMonth(m, -1)) {
    const date = occurrenceIn(item, m)
    if (date) dates.unshift(date)
  }
  return dates
}

/** What it costs (or brings) per month on average: a yearly R$ 120 is R$ 10. */
export function monthlyAmount(item: Pick<Recurring, 'amount' | 'frequency'>): number {
  return item.amount / FREQUENCIES[item.frequency].months
}

/** "todo dia 10"; "trimestral · dia 10 (jan, abr, jul, out)"; "anual · 10 de março" */
export function scheduleLabel(item: Pick<Recurring, 'frequency' | 'startDate'>): string {
  const first = parseDate(item.startDate)
  const day = first.getDate()
  if (item.frequency === 'monthly') return `todo dia ${day}`
  const label = FREQUENCIES[item.frequency].label.toLowerCase()
  if (item.frequency === 'yearly') return `${label} · ${first.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })}`
  const step = FREQUENCIES[item.frequency].months
  // In calendar order: a semiannual one starting in August is "fev, ago"
  const months = Array.from({ length: 12 / step }, (_, i) => (first.getMonth() + i * step) % 12)
    .sort((a, b) => a - b)
    .map((m) => new Date(2000, m, 1).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''))
  return `${label} · dia ${day} (${months.join(', ')})`
}

export type OccurrenceStatus = 'done' | 'pending' | 'overdue' | 'onCard'

export function statusLabel(status: OccurrenceStatus, kind: TransactionKind): string {
  if (status === 'onCard') return 'No cartão'
  if (status === 'done') return kind === 'income' ? 'Recebida' : 'Paga'
  if (status === 'overdue') return kind === 'income' ? 'Não recebida' : 'Atrasada'
  return kind === 'income' ? 'A receber' : 'Pendente'
}

/** One scheduled date of a recurring item, and what was entered for it. */
export interface Occurrence {
  item: Recurring
  /** YYYY-MM-DD it is scheduled for */
  date: string
  /** The transaction that settles it (paid, or entered and still pending) */
  transaction?: Transaction
  /** The entered amount, else the item's */
  amount: number
  /** No amount entered yet and the item varies */
  estimated: boolean
  status: OccurrenceStatus
}

/**
 * Every recurring item's occurrence in a month, with its status. Items on a card are settled by the
 * card's statement, so they are never pending; an entered transaction still overrides their amount.
 */
export function occurrencesIn(month: string, items: Recurring[], transactions: Transaction[], cardIds: Set<string>, todayIso: string): Occurrence[] {
  const links = settledBy(transactions)
  const occurrences: Occurrence[] = []
  for (const item of items) {
    const date = occurrenceIn(item, month)
    if (!date) continue
    const transaction = links.get(linkKey(item.id, date))
    const onCard = transaction ? Boolean(transaction.statementMonth) : cardIds.has(item.accountId)
    const status: OccurrenceStatus = onCard
      ? 'onCard'
      : transaction && !transaction.pending
        ? 'done'
        : (transaction?.date ?? date) < todayIso
          ? 'overdue'
          : 'pending'
    occurrences.push({ item, date, transaction, amount: transaction?.amount ?? item.amount, estimated: !transaction && item.variable, status })
  }
  return occurrences.sort((a, b) => a.date.localeCompare(b.date) || a.item.name.localeCompare(b.item.name))
}

/** Amounts entered for an item and not paid yet, for occurrences after `after` (YYYY-MM-DD; all when empty). */
export function unpaidFor(transactions: Transaction[], id: string, after = ''): Transaction[] {
  return transactions.filter((t) => t.pending && t.recurring?.id === id && t.recurring.date > after)
}

/** Transactions by the occurrence they settle; the latest edit wins if two claim the same one. */
export function settledBy(transactions: Transaction[]): Map<string, Transaction> {
  const links = new Map<string, Transaction>()
  for (const t of transactions) {
    if (!t.recurring) continue
    const key = linkKey(t.recurring.id, t.recurring.date)
    const current = links.get(key)
    if (!current || t.updatedAt > current.updatedAt) links.set(key, t)
  }
  return links
}

/**
 * Matches a transaction to an occurrence by month (there is at most one a month), so moving the
 * due day doesn't orphan what was already paid.
 */
export const linkKey = (id: string, date: string) => `${id}@${date.slice(0, 7)}`
