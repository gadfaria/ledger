import { describe, expect, it } from 'vitest'
import type { StatementView } from '@/modules/cards/statements'
import type { Account } from '@/modules/finance/types'
import type { Occurrence, Recurring } from '@/modules/recurring/types'
import type { Entry } from '@/modules/transactions/month-entries'
import { cumulativeByDay, daysInMonth, dueSoon, monthBalance, nextStatements } from './overview-data'

const entry = (date: string, amount: number, fields: Partial<Entry> = {}): Entry => ({
  key: `${date}-${amount}`,
  kind: 'expense',
  date,
  description: '',
  origin: '',
  category: 'other',
  amount,
  ...fields,
})

describe('daysInMonth', () => {
  it('handles February and leap years', () => {
    expect(daysInMonth('2027-02')).toBe(28)
    expect(daysInMonth('2028-02')).toBe(29)
    expect(daysInMonth('2026-12')).toBe(31)
  })
})

describe('cumulativeByDay', () => {
  it('adds up spending per day, minus refunds, skipping undated entries, income and other months', () => {
    const totals = cumulativeByDay(
      [
        entry('2026-12-01', 100),
        entry('2026-12-03', 50),
        entry('2026-12-03', 25),
        entry('2026-12-04', 10, { kind: 'income', category: 'refund' }),
        entry('2026-12-04', 5000, { kind: 'income', category: 'salary' }),
        entry('2026-12-01', 999, { undated: true }),
        entry('2026-11-30', 7),
      ],
      '2026-12',
    )
    expect(totals).toHaveLength(31)
    expect(totals.slice(0, 4)).toEqual([100, 100, 175, 165])
    expect(totals.at(-1)).toBe(165)
  })
})

const card = (id: string) => ({ id, name: id, type: 'creditCard', card: { dueDay: 15, closingDay: 8, lastDigits: '', limit: 0 } }) as Account
const view = (c: Account, month: string, status: StatementView['status'], amount = 100) =>
  ({ card: c, month, dueDate: `${month}-15`, status, amount }) as StatementView

describe('nextStatements', () => {
  const nubank = card('nubank')
  const itau = card('itau')
  const statements: Record<string, StatementView> = {
    'nubank 2026-12': view(nubank, '2026-12', 'overdue'),
    'itau 2026-12': view(itau, '2026-12', 'paid'),
  }
  const statementOf = (c: Account, m: string) => statements[`${c.id} ${m}`] ?? view(c, m, 'open', 0)

  it('takes the oldest unpaid statement, else the open one', () => {
    // On 20/12 the open statement (closing on the 8th, due on the 15th) is January's
    expect(nextStatements([itau, nubank], '2026-12-20', statementOf).map((s) => [s.card.id, s.month])).toEqual([
      ['nubank', '2026-12'],
      ['itau', '2027-01'],
    ])
  })
})

describe('dueSoon', () => {
  const rent = { id: 'rent', kind: 'expense', name: 'Aluguel' } as Recurring
  const salary = { id: 'salary', kind: 'income', name: 'Salário' } as Recurring
  const occurrence = (item: Recurring, date: string, status: Occurrence['status']): Occurrence => ({ item, date, amount: 100, estimated: false, status })

  it('lists unpaid bills and statements due within the window, overdue included', () => {
    const occurrences = [occurrence(rent, '2026-12-05', 'overdue'), occurrence(rent, '2026-11-05', 'done'), occurrence(salary, '2026-12-20', 'pending')]
    const due = (days: number) =>
      dueSoon(occurrences, [view(card('nubank'), '2027-01', 'closed'), view(card('itau'), '2026-12', 'paid')], '2026-12-12', days).map((d) => d.name)
    // 30 days from 12/12 ends on 11/01
    expect(due(30)).toEqual(['Aluguel'])
    expect(due(40)).toEqual(['Aluguel', 'Fatura nubank'])
  })
})

describe('monthBalance', () => {
  it('counts what happened up to today, and what is still scheduled for the forecast', () => {
    const entries = [
      entry('2026-12-05', 1_000_000, { kind: 'income', category: 'salary' }),
      entry('2026-12-03', 200_000),
      entry('2026-12-04', 5_000, { kind: 'income', category: 'refund' }),
      entry('2026-12-01', 30_000, { undated: true }),
      entry('2026-12-20', 300_000),
    ]
    expect(monthBalance(entries, '2026-12-12')).toEqual({ soFar: 775_000, forecast: 475_000 })
  })
})
