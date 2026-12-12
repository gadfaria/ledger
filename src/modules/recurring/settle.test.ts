import { describe, expect, it } from 'vitest'
import type { Account } from '@/modules/finance/types'
import type { Transaction } from '@/modules/transactions/types'
import { settlement } from './settle'
import type { Occurrence, Recurring } from './types'

const syncable = { createdAt: '', updatedAt: '', deleted: false }
const checking: Account = { ...syncable, id: 'checking', institution: 'Itaú', name: '', type: 'checking' }
const card: Account = { ...syncable, id: 'card', institution: 'Nubank', name: 'Nubank', type: 'creditCard', card: { lastDigits: '', limit: 0, closingDay: 8, dueDay: 15 } }

const item = (accountId: string): Recurring => ({
  ...syncable,
  id: 'r',
  kind: 'expense',
  name: 'Luz',
  category: 'electricity',
  amount: 20000,
  variable: true,
  frequency: 'monthly',
  startDate: '2026-01-20',
  endDate: '',
  accountId,
  url: '',
  notes: '',
})

const occurrence = (accountId: string, transaction?: Transaction): Occurrence => ({
  item: item(accountId),
  date: '2026-12-20',
  transaction,
  amount: 20000,
  estimated: true,
  status: 'pending',
})

const values = { amount: 18750, done: true, paidAt: '2026-12-18', notes: '' }

describe('settlement', () => {
  it('is dated when paid, or on the due date while pending', () => {
    expect(settlement(occurrence('checking'), values, [checking, card])).toMatchObject({
      date: '2026-12-18',
      amount: 18750,
      accountId: 'checking',
      pending: undefined,
      recurring: { id: 'r', date: '2026-12-20' },
    })
    expect(settlement(occurrence('checking'), { ...values, done: false }, [checking])).toMatchObject({ date: '2026-12-20', pending: true })
  })

  it('goes on the statement of the card it is charged to', () => {
    // 20/12 is after the closing on the 8th: January's statement
    expect(settlement(occurrence('card'), values, [checking, card])).toMatchObject({ date: '2026-12-20', statementMonth: '2027-01', pending: undefined })
  })

  it('keeps what was changed on an existing transaction, and drops a deleted account', () => {
    const existing = { ...syncable, id: 't', kind: 'expense', amount: 1, date: '2026-12-20', description: 'Conta de luz', category: 'water', accountId: 'gone', notes: '' } as Transaction
    expect(settlement(occurrence('checking', existing), values, [checking])).toMatchObject({ description: 'Conta de luz', category: 'water', accountId: '' })
  })
})
