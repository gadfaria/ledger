import { describe, expect, it } from 'vitest'
import type { Entry } from '../expenses/month-entries'
import type { Bill } from '../expenses/types'
import type { MonthRow } from '../expenses/useBills'
import { cumulativeByDay, daysInMonth, openStatements, upcoming } from './overview-data'

const entry = (date: string, amount: number, undated = false): Entry => ({
  key: `${date}-${amount}`,
  date,
  description: '',
  origin: '',
  category: '',
  amount,
  source: 'cards',
  undated,
})

const bill = (id: string, category: Bill['category']): Bill => ({ id, name: id, category }) as Bill

const row = (b: Bill, month: string, dueDate: string, status: MonthRow['status'], amount = 100): MonthRow => ({
  bill: b,
  month,
  payment: undefined,
  dueDate,
  amount,
  estimated: false,
  status,
  purchases: [],
  charges: [],
})

describe('daysInMonth', () => {
  it('handles February and leap years', () => {
    expect(daysInMonth('2027-02')).toBe(28)
    expect(daysInMonth('2028-02')).toBe(29)
    expect(daysInMonth('2026-12')).toBe(31)
  })
})

describe('cumulativeByDay', () => {
  it('adds up each day and skips undated and other months', () => {
    const totals = cumulativeByDay(
      [entry('2026-12-01', 100), entry('2026-12-03', 50), entry('2026-12-03', 25), entry('2026-12-01', 999, true), entry('2026-11-30', 7)],
      '2026-12',
    )
    expect(totals).toHaveLength(31)
    expect(totals.slice(0, 4)).toEqual([100, 100, 175, 175])
    expect(totals.at(-1)).toBe(175)
  })
})

describe('openStatements', () => {
  const nubank = bill('nubank', 'creditCard')
  const itau = bill('itau', 'creditCard')
  const rent = bill('rent', 'rent')
  const rows: Record<string, MonthRow[]> = {
    '2026-11': [row(nubank, '2026-11', '2026-11-15', 'paid')],
    '2026-12': [row(nubank, '2026-12', '2026-12-15', 'paid'), row(itau, '2026-12', '2026-12-22', 'pending'), row(rent, '2026-12', '2026-12-05', 'pending')],
    '2027-01': [row(nubank, '2027-01', '2027-01-15', 'pending'), row(itau, '2027-01', '2027-01-22', 'pending')],
  }
  const monthRows = (m: string) => rows[m] ?? []

  it('takes each card’s first unpaid statement, earliest due first', () => {
    expect(openStatements(monthRows, '2026-12').map((r) => [r.bill.id, r.dueDate])).toEqual([
      ['itau', '2026-12-22'],
      ['nubank', '2027-01-15'],
    ])
  })

  it('lists unpaid rows due within the window, overdue included', () => {
    const due = (days: number) => upcoming(monthRows, '2026-12-12', days).map((r) => `${r.bill.id} ${r.dueDate}`)
    // 30 days from 12/12 ends on 11/01
    expect(due(30)).toEqual(['rent 2026-12-05', 'itau 2026-12-22'])
    expect(due(40)).toEqual(['rent 2026-12-05', 'itau 2026-12-22', 'nubank 2027-01-15'])
  })
})
