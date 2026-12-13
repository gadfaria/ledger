import { addDays, shiftMonth } from '@/lib/format'
import { firstStatementMonth, type StatementView } from '@/modules/cards/statements'
import type { Account } from '@/modules/finance/types'
import { linkKey, RECURRING_HREF, type Occurrence } from '@/modules/recurring/types'
import { totals, type Entry } from '@/modules/transactions/month-entries'

/** Days in a YYYY-MM month. */
export function daysInMonth(month: string): number {
  const [year, m] = month.split('-').map(Number)
  return new Date(year, m, 0).getDate()
}

/**
 * Running total of a month's spending, one value per day (index 0 is day 1): money out, minus refunds.
 * Entries with no real date (the unitemized part of a statement) are left out, so the line follows what was actually bought when.
 */
export function cumulativeByDay(entries: Entry[], month: string): number[] {
  const perDay = new Array<number>(daysInMonth(month)).fill(0)
  for (const entry of entries) {
    if (entry.undated || !entry.date.startsWith(month)) continue
    const sign = entry.kind === 'expense' ? 1 : entry.kind === 'income' && entry.category === 'refund' ? -1 : 0
    perDay[Number(entry.date.slice(8, 10)) - 1] += sign * entry.amount
  }
  let sum = 0
  return perDay.map((amount) => (sum += amount))
}

/** Each card's statement to watch: the oldest one still unpaid, or else the open one. Earliest due first. */
export function nextStatements(cards: Account[], todayIso: string, statementOf: (card: Account, month: string) => StatementView): StatementView[] {
  return cards
    .map((card) => {
      const open = firstStatementMonth(card.card ?? { dueDay: 1, closingDay: 0 }, todayIso)
      const unpaid = [3, 2, 1]
        .map((k) => statementOf(card, shiftMonth(open, -k)))
        .find((s) => s.status !== 'paid' && s.amount > 0)
      return unpaid ?? statementOf(card, open)
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
}

/** Something to pay: a recurring bill or a card statement. */
export interface Due {
  key: string
  name: string
  dueDate: string
  amount: number
  href: string
  estimated: boolean
}

/** Unpaid bills and statements that are overdue or due in the next `days` days, earliest first. */
export function dueSoon(occurrences: Occurrence[], statements: StatementView[], todayIso: string, days = 30): Due[] {
  const until = addDays(todayIso, days)
  const bills: Due[] = occurrences
    .filter((o) => o.item.kind === 'expense' && (o.status === 'pending' || o.status === 'overdue'))
    .map((o) => ({
      key: linkKey(o.item.id, o.date),
      name: o.item.name,
      // An amount entered ahead of time may move the due date
      dueDate: o.transaction?.date ?? o.date,
      amount: o.amount,
      href: RECURRING_HREF,
      estimated: o.estimated,
    }))
  const cards: Due[] = statements
    .filter((s) => s.status !== 'paid' && s.amount > 0)
    .map((s) => ({
      key: `${s.card.id}-${s.month}`,
      name: `Fatura ${s.card.name}`,
      dueDate: s.dueDate,
      amount: s.amount,
      href: `#/cards/${s.card.id}`,
      estimated: s.status === 'open',
    }))
  return [...bills, ...cards].filter((d) => d.dueDate <= until).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name))
}

/** Money in minus money out in a month: up to today, and with everything still scheduled. */
export function monthBalance(entries: Entry[], todayIso: string): { soFar: number; forecast: number } {
  const balance = ({ spent, received }: { spent: number; received: number }) => received - spent
  // Undated entries (the part of a statement with no transactions) already happened
  return { soFar: balance(totals(entries.filter((e) => e.undated || e.date <= todayIso))), forecast: balance(totals(entries)) }
}
