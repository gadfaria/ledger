import { describe, expect, it } from 'vitest'
import type { Transaction } from '@/modules/transactions/types'
import { monthlyAmount, nextOccurrence, occurrenceIn, occurrencesIn, occurrencesUpTo, scheduleLabel, unpaidFor, type Recurring } from './types'

const syncable = { createdAt: '', updatedAt: '2026-01-01', deleted: false }

const item = (fields: Partial<Recurring> = {}): Recurring => ({
  ...syncable,
  id: 'rent',
  kind: 'expense',
  name: 'Aluguel',
  category: 'rent',
  amount: 280000,
  variable: false,
  frequency: 'monthly',
  startDate: '2026-01-31',
  endDate: '',
  accountId: 'checking',
  url: '',
  notes: '',
  ...fields,
})

const tx = (fields: Partial<Transaction>): Transaction => ({
  ...syncable,
  id: 't',
  kind: 'expense',
  amount: 280000,
  date: '2026-12-05',
  description: 'Aluguel',
  category: 'rent',
  accountId: 'checking',
  notes: '',
  ...fields,
})

describe('occurrenceIn', () => {
  it('clamps the day per month without drifting', () => {
    expect(occurrenceIn(item(), '2026-02')).toBe('2026-02-28')
    expect(occurrenceIn(item(), '2026-03')).toBe('2026-03-31')
  })

  it('repeats every few months from the start, and stops at the end date', () => {
    const quarterly = item({ frequency: 'quarterly', startDate: '2026-01-10' })
    expect(['2026-01', '2026-02', '2026-04'].map((m) => occurrenceIn(quarterly, m))).toEqual(['2026-01-10', null, '2026-04-10'])
    expect(occurrenceIn(item({ startDate: '2026-01-10' }), '2025-12')).toBeNull()
    expect(occurrenceIn(item({ startDate: '2026-01-10', endDate: '2026-05-09' }), '2026-05')).toBeNull()
  })
})

describe('nextOccurrence', () => {
  it('finds the first date on or after the given day', () => {
    const yearly = item({ frequency: 'yearly', startDate: '2024-03-15' })
    expect(nextOccurrence(yearly, '2026-03-15')).toBe('2026-03-15')
    expect(nextOccurrence(yearly, '2026-03-16')).toBe('2027-03-15')
    expect(nextOccurrence(item({ startDate: '2027-01-05' }), '2026-12-12')).toBe('2027-01-05')
  })

  it('is null once ended', () => {
    expect(nextOccurrence(item({ startDate: '2026-01-05', endDate: '2026-11-30' }), '2026-12-12')).toBeNull()
  })
})

describe('occurrencesUpTo', () => {
  it('walks back from a month, oldest first, without going before the start', () => {
    const bimonthly = item({ frequency: 'bimonthly', startDate: '2026-07-10' })
    expect(occurrencesUpTo(bimonthly, '2026-12', 3)).toEqual(['2026-07-10', '2026-09-10', '2026-11-10'])
    expect(occurrencesUpTo(bimonthly, '2026-12', 2)).toEqual(['2026-09-10', '2026-11-10'])
  })
})

describe('labels and amounts', () => {
  it('spreads the amount over the months it covers', () => {
    expect(monthlyAmount(item({ amount: 12000, frequency: 'yearly' }))).toBe(1000)
  })

  it('describes the schedule', () => {
    expect(scheduleLabel(item({ startDate: '2026-01-10' }))).toBe('todo dia 10')
    expect(scheduleLabel(item({ frequency: 'quarterly', startDate: '2026-01-10' }))).toBe('trimestral · dia 10 (jan, abr, jul, out)')
    expect(scheduleLabel(item({ frequency: 'semiannual', startDate: '2026-08-01' }))).toBe('semestral · dia 1 (fev, ago)')
  })
})

describe('occurrencesIn', () => {
  const today = '2026-12-12'
  const statusOf = (items: Recurring[], transactions: Transaction[], cards: string[] = []) =>
    occurrencesIn('2026-12', items, transactions, new Set(cards), today).map((o) => [o.item.id, o.status, o.amount, o.estimated])

  it('is overdue or pending by date until a transaction settles it', () => {
    const rent = item({ startDate: '2026-01-05' })
    const water = item({ id: 'water', variable: true, amount: 9000, startDate: '2026-01-20' })
    expect(statusOf([rent, water], [])).toEqual([
      ['rent', 'overdue', 280000, false],
      ['water', 'pending', 9000, true],
    ])
    const paid = tx({ recurring: { id: 'rent', date: '2026-12-05' } })
    const entered = tx({ id: 'w', amount: 8730, date: '2026-12-20', pending: true, recurring: { id: 'water', date: '2026-12-20' } })
    expect(statusOf([rent, water], [paid, entered])).toEqual([
      ['rent', 'done', 280000, false],
      ['water', 'pending', 8730, false],
    ])
  })

  it('leaves items on a card to the statement', () => {
    const netflix = item({ id: 'netflix', amount: 4490, accountId: 'nubank', startDate: '2026-01-02' })
    expect(statusOf([netflix], [], ['nubank'])).toEqual([['netflix', 'onCard', 4490, false]])
    const raised = tx({ amount: 5590, accountId: 'nubank', statementMonth: '2027-01', recurring: { id: 'netflix', date: '2026-12-02' } })
    expect(statusOf([netflix], [raised], ['nubank'])).toEqual([['netflix', 'onCard', 5590, false]])
  })

  it('still counts a payment after the due day moved', () => {
    const rent = item({ startDate: '2026-01-10' })
    expect(statusOf([rent], [tx({ recurring: { id: 'rent', date: '2026-12-05' } })])[0][1]).toBe('done')
  })

  it('ignores a transaction for another date', () => {
    const rent = item({ startDate: '2026-01-05' })
    expect(statusOf([rent], [tx({ recurring: { id: 'rent', date: '2026-11-05' } })])[0][1]).toBe('overdue')
  })
})

describe('unpaidFor', () => {
  const paid = tx({ id: 'paid', recurring: { id: 'rent', date: '2026-11-05' } })
  const unpaid = tx({ id: 'unpaid', pending: true, recurring: { id: 'rent', date: '2026-12-05' } })
  const later = tx({ id: 'later', pending: true, recurring: { id: 'rent', date: '2027-01-05' } })
  const other = tx({ id: 'other', pending: true, recurring: { id: 'water', date: '2026-12-20' } })
  const ids = (list: Transaction[]) => list.map((t) => t.id)

  it("finds the item's amounts not paid yet, optionally only after a date", () => {
    expect(ids(unpaidFor([paid, unpaid, later, other], 'rent'))).toEqual(['unpaid', 'later'])
    expect(ids(unpaidFor([paid, unpaid, later, other], 'rent', '2026-12-12'))).toEqual(['later'])
  })
})
