import { describe, expect, it } from 'vitest'
import { buildSeries, valueAt } from './net-worth'
import type { Account, BalanceEntry } from './types'

const account = (id: string, closedAt?: string): Account => ({
  id,
  createdAt: '',
  updatedAt: '',
  deleted: false,
  institution: id,
  name: '',
  type: 'checking',
  closedAt,
})

const balance = (accountId: string, date: string, amount: number, updatedAt = '1'): BalanceEntry => ({
  id: `${accountId}-${date}-${updatedAt}`,
  createdAt: '',
  updatedAt,
  deleted: false,
  accountId,
  date,
  amount,
})

const history = (entries: BalanceEntry[]) => {
  const map = new Map<string, BalanceEntry[]>()
  for (const e of entries) map.set(e.accountId, [...(map.get(e.accountId) ?? []), e])
  return map
}

describe('buildSeries', () => {
  it('adds up each account’s latest balance on every day one changes, up to today', () => {
    const entries = history([balance('a', '2026-10-01', 1000), balance('b', '2026-10-15', 500), balance('a', '2026-11-01', 1200)])
    expect(buildSeries([account('a'), account('b')], entries, '2026-12-12')).toEqual([
      { date: '2026-10-01', total: 1000 },
      { date: '2026-10-15', total: 1500 },
      { date: '2026-11-01', total: 1700 },
      { date: '2026-12-12', total: 1700 },
    ])
  })

  it('takes the latest recorded balance when a day has two', () => {
    const entries = history([balance('a', '2026-10-01', 1000, '2'), balance('a', '2026-10-01', 900, '1')])
    expect(buildSeries([account('a')], entries, '2026-10-01')).toEqual([{ date: '2026-10-01', total: 1000 }])
  })

  it('counts a closed account as zero from the closing day, ignoring later balances', () => {
    const entries = history([
      balance('a', '2026-10-01', 1000),
      balance('b', '2026-10-01', 500),
      balance('b', '2026-11-10', 400),
      balance('b', '2026-12-01', 999),
    ])
    expect(buildSeries([account('a'), account('b', '2026-11-10')], entries, '2026-12-12')).toEqual([
      { date: '2026-10-01', total: 1500 },
      { date: '2026-11-10', total: 1000 },
      { date: '2026-12-12', total: 1000 },
    ])
  })

  it('leaves a closed account with no balances out', () => {
    expect(buildSeries([account('a', '2026-11-10')], new Map(), '2026-12-12')).toEqual([])
  })
})

describe('valueAt', () => {
  const series = [
    { date: '2026-10-01', total: 1000 },
    { date: '2026-11-01', total: 1500 },
  ]

  it('takes the last point on or before the day', () => {
    expect(valueAt(series, '2026-10-20')).toBe(1000)
    expect(valueAt(series, '2026-11-01')).toBe(1500)
    expect(valueAt(series, '2026-09-30')).toBeUndefined()
  })
})
