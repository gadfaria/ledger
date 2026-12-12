import { describe, expect, it } from 'vitest'
import type { Subscription } from '@/modules/expenses/subscription-types'
import type { Account } from '@/modules/finance/types'
import { monthEntries, statementsAround, totals, type Entry } from './month-entries'
import type { Statement, Transaction } from './types'

const syncable = { createdAt: '', updatedAt: '', deleted: false }
// Closes on the 8th, due on the 15th: the statement due in November covers 08/09 to 07/10
const card: Account = { ...syncable, id: 'card', institution: 'Nubank', name: 'Nubank', type: 'creditCard', card: { lastDigits: '', limit: 0, closingDay: 8, dueDay: 15 } }
const checking: Account = { ...syncable, id: 'checking', institution: 'Itaú', name: '', type: 'checking' }

const tx = (id: string, fields: Partial<Transaction>): Transaction => ({
  ...syncable,
  id,
  kind: 'expense',
  amount: 1000,
  date: '2026-10-02',
  description: id,
  category: 'other',
  accountId: card.id,
  statementMonth: '2026-11',
  notes: '',
  ...fields,
})

const netflix: Subscription = {
  ...syncable,
  id: 'netflix',
  name: 'Netflix',
  category: 'streaming',
  amount: 4490,
  cycle: 'monthly',
  startDate: '2026-01-20',
  paymentMethod: 'Nubank',
  cardId: card.id,
  url: '',
  notes: '',
  cancelledAt: '',
}

function entriesOf(month: string, transactions: Transaction[], records: Statement[] = [], subscriptions: Subscription[] = []) {
  return monthEntries(month, {
    transactions,
    accounts: [card, checking],
    billRows: [],
    subscriptions,
    statements: statementsAround([card], month, transactions, records, subscriptions, '2026-12-12'),
  })
}

const sum = (entries: Entry[]) => entries.reduce((s, e) => s + e.amount, 0)

describe('totals', () => {
  it('counts a refund against spending and other income as money in', () => {
    const entries = entriesOf('2026-10', [
      tx('market', { amount: 5000 }),
      tx('refund', { kind: 'income', category: 'refund', amount: 1500 }),
      tx('salary', { kind: 'income', category: 'salary', amount: 900000, accountId: checking.id, statementMonth: undefined }),
    ])
    expect(totals(entries)).toEqual({ spent: 3500, received: 900000 })
  })
})

describe('monthEntries', () => {
  it('lists transactions by their own date, with the account and installment', () => {
    const entries = entriesOf('2026-10', [
      tx('in', { installment: { number: 2, count: 3, groupId: 'g', purchaseDate: '2026-09-02' } }),
      tx('out', { date: '2026-09-30' }),
    ])
    expect(entries.map((e) => [e.description, e.origin, e.note])).toEqual([['in', 'Nubank', '2/3']])
  })

  it('names bank accounts by institution and type', () => {
    const [entry] = entriesOf('2026-10', [tx('pix', { accountId: checking.id, statementMonth: undefined })])
    expect(entry.origin).toBe('Itaú · Conta corrente')
  })

  it('puts the unitemized part of a statement, undated, in the month it was spent', () => {
    const record: Statement = { ...syncable, id: 's', cardId: card.id, month: '2026-11', amount: 10000, paidAt: '2026-11-14', notes: '', attachments: [] }
    const transactions = [tx('market', { amount: 3000 })]
    const rest = (month: string) => entriesOf(month, transactions, [record]).filter((e) => e.undated)
    expect(rest('2026-10').map((e) => [e.amount, e.category, e.href])).toEqual([[7000, null, '#/cards/card']])
    expect(rest('2026-11')).toEqual([])
  })

  it('counts a subscription charged to a card once, not again in the statement total', () => {
    // The statement total (R$ 100) covers the purchase, the subscription and R$ 25,10 not itemized
    const record: Statement = { ...syncable, id: 's', cardId: card.id, month: '2026-11', amount: 10000, paidAt: '', notes: '', attachments: [] }
    const entries = entriesOf('2026-10', [tx('market', { amount: 3000 })], [record], [netflix])
    expect(entries.map((e) => [e.description, e.amount])).toEqual([
      ['Netflix', 4490],
      ['market', 3000],
      ['Gastos não detalhados', 2510],
    ])
    expect(sum(entries)).toBe(10000)
  })
})
