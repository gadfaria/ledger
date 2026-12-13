import { describe, expect, it } from 'vitest'
import { accountRemoval, paymentWrites } from './transfers'
import type { Transaction } from './types'

const tx = (id: string, fields: Partial<Transaction>): Transaction => ({
  id,
  createdAt: '',
  updatedAt: '',
  deleted: false,
  kind: 'expense',
  amount: 1000,
  date: '2026-12-01',
  description: id,
  category: 'other',
  accountId: 'checking',
  notes: '',
  ...fields,
})
const payment = (id: string, fields: Partial<Transaction> = {}) =>
  tx(id, { kind: 'transfer', amount: 200000, toAccountId: 'card', paysStatement: '2026-12', ...fields })
const pay = { accountId: 'checking', amount: 250000, description: 'Fatura Nubank' }

describe('paymentWrites', () => {
  it('creates the transfer paying the statement', () => {
    const [created] = paymentWrites([], 'card', '2026-12', '2026-12-14', pay)
    expect(created).toMatchObject({ kind: 'transfer', amount: 250000, date: '2026-12-14', accountId: 'checking', toAccountId: 'card', paysStatement: '2026-12' })
  })

  it('updates the one already there, keeping what it had', () => {
    const existing = payment('p', { externalId: 'bank', description: 'Pagamento de fatura' })
    const [updated] = paymentWrites([existing, payment('other month', { paysStatement: '2026-11' })], 'card', '2026-12', '2026-12-14', pay)
    expect(updated).toMatchObject({ id: 'p', amount: 250000, date: '2026-12-14', externalId: 'bank', description: 'Pagamento de fatura' })
  })

  it('deletes every transfer paying it on null, and changes nothing on undefined', () => {
    const list = [payment('a'), payment('b'), payment('other card', { toAccountId: 'itau' })]
    expect(paymentWrites(list, 'card', '2026-12', '', null).map((t) => [t.id, t.deleted])).toEqual([
      ['a', true],
      ['b', true],
    ])
    expect(paymentWrites(list, 'card', '2026-12', '2026-12-14', undefined)).toEqual([])
  })

  it('leaves a statement paid in parts alone', () => {
    expect(paymentWrites([payment('a'), payment('b')], 'card', '2026-12', '2026-12-14', pay)).toEqual([])
  })
})

describe('accountRemoval', () => {
  const list = [
    tx('spent', {}),
    tx('elsewhere', { accountId: 'itau' }),
    payment('paid from it'),
    tx('to savings', { kind: 'transfer', toAccountId: 'savings' }),
    tx('from untracked', { kind: 'transfer', accountId: '', toAccountId: 'checking' }),
    tx('into it', { kind: 'transfer', accountId: 'itau', toAccountId: 'checking' }),
  ]

  it('deletes what went through the account and keeps transfers for the other side', () => {
    expect(accountRemoval(list, 'checking').map((t) => [t.id, t.deleted, t.accountId, t.toAccountId])).toEqual([
      ['spent', true, 'checking', undefined],
      ['paid from it', false, '', 'card'],
      ['to savings', false, '', 'savings'],
      ['from untracked', true, '', 'checking'],
      ['into it', false, 'itau', ''],
    ])
  })

  it('unlinks the statement a transfer paid when the card goes', () => {
    const [unlinked] = accountRemoval([payment('p')], 'card')
    expect([unlinked.deleted, unlinked.accountId, unlinked.toAccountId, unlinked.paysStatement]).toEqual([false, 'checking', '', undefined])
  })
})
