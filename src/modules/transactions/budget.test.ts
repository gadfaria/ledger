import { describe, expect, it } from 'vitest'
import { mergeById } from '@/domain/merge'
import { budgetLines, budgetTotals, budgetWrites, limitsFor, spentByCategory, type Budget } from './budget'
import type { Entry } from './month-entries'

const budget = (category: Budget['category'], amount: number, month: string, updatedAt = '1'): Budget => ({
  id: `${category}-${month}-${updatedAt}`,
  createdAt: '',
  updatedAt,
  deleted: false,
  category,
  amount,
  month,
})

const entry = (category: Entry['category'], amount: number, date: string, kind: Entry['kind'] = 'expense'): Entry => ({
  key: `${category}-${date}-${amount}`,
  kind,
  date,
  description: '',
  origin: '',
  category,
  amount,
})

describe('limitsFor', () => {
  const budgets = [budget('groceries', 120000, '2026-09'), budget('groceries', 150000, '2026-11'), budget('leisure', 40000, '2026-09'), budget('leisure', 0, '2026-12')]

  it('uses the latest limit set on or before the month', () => {
    expect([...limitsFor('2026-10', budgets)]).toEqual([
      ['groceries', 120000],
      ['leisure', 40000],
    ])
    expect([...limitsFor('2026-12', budgets)]).toEqual([['groceries', 150000]])
    expect(limitsFor('2026-08', budgets).size).toBe(0)
  })

  it('takes the latest edit when a month was set twice', () => {
    expect(limitsFor('2026-11', [budget('groceries', 1, '2026-11', '2'), budget('groceries', 2, '2026-11', '1')]).get('groceries')).toBe(1)
  })
})

describe('budgetWrites', () => {
  const saved = [budget('restaurants', 25000, '2026-09'), budget('restaurants', 8000, '2026-12'), budget('leisure', 40000, '2026-09')]
  // What the collection holds after a save
  const apply = (budgets: Budget[], writes: Budget[]) => mergeById(budgets, writes).filter((b) => !b.deleted)

  it('writes only the categories whose limit changes', () => {
    const writes = budgetWrites(
      '2026-10',
      new Map([
        ['restaurants', 25000],
        ['leisure', 50000],
        ['pet', 0],
      ]),
      saved,
    )
    expect(writes).toEqual([expect.objectContaining({ category: 'leisure', amount: 50000, month: '2026-10', deleted: false })])
    expect(limitsFor('2026-12', apply(saved, writes)).get('restaurants')).toBe(8000)
  })

  it('reaches the months after, replacing later limits of that category', () => {
    const after = apply(saved, budgetWrites('2026-10', new Map([['restaurants', 30000]]), saved))
    expect(limitsFor('2026-09', after).get('restaurants')).toBe(25000)
    expect(limitsFor('2026-10', after).get('restaurants')).toBe(30000)
    expect(limitsFor('2027-01', after).get('restaurants')).toBe(30000)
  })

  it('updates the month entry when saved twice', () => {
    const first = budgetWrites('2026-11', new Map([['leisure', 50000]]), saved)
    const second = budgetWrites('2026-11', new Map([['leisure', 60000]]), apply(saved, first))
    expect(second).toEqual([expect.objectContaining({ id: first[0].id, amount: 60000, month: '2026-11' })])
  })

  it('removes a cleared limit from that month on', () => {
    const after = apply(saved, budgetWrites('2026-11', new Map([['leisure', 0]]), saved))
    expect(limitsFor('2026-10', after).get('leisure')).toBe(40000)
    expect(limitsFor('2026-11', after).has('leisure')).toBe(false)
  })
})

describe('budgetLines', () => {
  const entries = [
    entry('groceries', 50000, '2026-12-03'),
    entry('groceries', 30000, '2026-12-20'),
    entry('leisure', 50000, '2026-12-05'),
    entry('travel', 99900, '2026-12-01'),
    entry('refund', 2000, '2026-12-04', 'income'),
    entry(null, 70000, '2026-12-01'),
  ]
  const limits = new Map([
    ['groceries', 150000],
    ['leisure', 40000],
    ['pet', 20000],
  ] as const)

  it('splits spending up to today from what is still scheduled, most used first', () => {
    expect(budgetLines(limits, entries, '2026-12-12')).toEqual([
      { category: 'leisure', limit: 40000, spent: 50000, scheduled: 0 },
      { category: 'groceries', limit: 150000, spent: 50000, scheduled: 30000 },
      { category: 'pet', limit: 20000, spent: 0, scheduled: 0 },
    ])
  })

  it('adds up the lines', () => {
    expect(budgetTotals(budgetLines(limits, entries, '2026-12-12'))).toEqual({ limit: 210000, spent: 100000, scheduled: 30000 })
  })

  it('totals every category for the budget form', () => {
    expect([...spentByCategory(entries)]).toEqual([
      ['groceries', 80000],
      ['leisure', 50000],
      ['travel', 99900],
    ])
  })
})
