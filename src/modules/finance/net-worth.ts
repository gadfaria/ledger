import type { Account, BalanceEntry } from './types'

export interface SeriesPoint {
  /** YYYY-MM-DD */
  date: string
  /** Net worth in cents on that day */
  total: number
}

/** Newest balance first: by date, then by when it was recorded. */
export function byNewest(a: BalanceEntry, b: BalanceEntry): number {
  return b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt)
}

interface Change {
  accountId: string
  date: string
  amount: number
  /** Applied after the balances of the same day */
  closing: boolean
  updatedAt: string
}

/**
 * Net worth over time: on each day with a balance entry, the sum of every
 * account's most recent balance up to that day. A closed account counts as zero
 * from the day it closed, and balances after it are ignored. Extended to today.
 */
export function buildSeries(accounts: Account[], history: Map<string, BalanceEntry[]>, todayIso: string): SeriesPoint[] {
  const changes: Change[] = accounts.flatMap((a) => {
    const balances = (history.get(a.id) ?? [])
      .filter((e) => !a.closedAt || e.date <= a.closedAt)
      .map((e) => ({ accountId: a.id, date: e.date, amount: e.amount, closing: false, updatedAt: e.updatedAt }))
    if (!a.closedAt || balances.length === 0) return balances
    return [...balances, { accountId: a.id, date: a.closedAt, amount: 0, closing: true, updatedAt: '' }]
  })
  changes.sort((a, b) => a.date.localeCompare(b.date) || Number(a.closing) - Number(b.closing) || a.updatedAt.localeCompare(b.updatedAt))

  const current = new Map<string, number>()
  const series: SeriesPoint[] = []
  for (const change of changes) {
    current.set(change.accountId, change.amount)
    let total = 0
    for (const amount of current.values()) total += amount
    if (series.at(-1)?.date === change.date) series[series.length - 1].total = total
    else series.push({ date: change.date, total })
  }
  const last = series.at(-1)
  if (last && last.date < todayIso) series.push({ date: todayIso, total: last.total })
  return series
}

/** Net worth on a given day (the last point on or before it), or undefined before the first record. */
export function valueAt(series: SeriesPoint[], date: string): number | undefined {
  let value: number | undefined
  for (const point of series) {
    if (point.date > date) break
    value = point.total
  }
  return value
}
