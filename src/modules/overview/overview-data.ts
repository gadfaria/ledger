import { addDays, shiftMonth } from '@/lib/format'
import type { Entry } from '../expenses/month-entries'
import { isCard } from '../expenses/types'
import type { MonthRow } from '../expenses/useBills'

/** Days in a YYYY-MM month. */
export function daysInMonth(month: string): number {
  const [year, m] = month.split('-').map(Number)
  return new Date(year, m, 0).getDate()
}

/**
 * Running total of a month's spending, one value per day (index 0 is day 1). Entries with no real date
 * (the unitemized part of a statement) are left out, so the line follows what was actually bought when.
 */
export function cumulativeByDay(entries: Entry[], month: string): number[] {
  const perDay = new Array<number>(daysInMonth(month)).fill(0)
  for (const entry of entries) {
    if (entry.undated || !entry.date.startsWith(month)) continue
    perDay[Number(entry.date.slice(8, 10)) - 1] += entry.amount
  }
  let sum = 0
  return perDay.map((amount) => (sum += amount))
}

/** Each card's next unpaid statement (overdue ones included), earliest due first. */
export function openStatements(monthRows: (month: string) => MonthRow[], month: string): MonthRow[] {
  const byCard = new Map<string, MonthRow>()
  for (const m of [shiftMonth(month, -1), month, shiftMonth(month, 1), shiftMonth(month, 2)]) {
    for (const row of monthRows(m)) {
      if (!isCard(row.bill) || row.status === 'paid' || byCard.has(row.bill.id)) continue
      byCard.set(row.bill.id, row)
    }
  }
  return [...byCard.values()].sort((a, b) => a.dueDate.localeCompare(b.dueDate))
}

/** Unpaid bills and statements that are overdue or due in the next `days` days, earliest first. */
export function upcoming(monthRows: (month: string) => MonthRow[], todayIso: string, days = 30): MonthRow[] {
  const month = todayIso.slice(0, 7)
  const until = addDays(todayIso, days)
  return [shiftMonth(month, -1), month, shiftMonth(month, 1)]
    .flatMap((m) => monthRows(m))
    .filter((row) => row.status !== 'paid' && row.dueDate <= until)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.bill.name.localeCompare(b.bill.name))
}
