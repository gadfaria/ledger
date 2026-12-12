import { describe, expect, it } from 'vitest'
import { rewritePurchase } from './purchases'
import type { PurchaseInput } from './types'

const purchase = (fields: Partial<PurchaseInput> = {}): PurchaseInput => ({
  kind: 'expense',
  description: 'Fone',
  category: 'shopping',
  accountId: 'card',
  amount: 30000,
  date: '2026-12-03',
  count: 3,
  firstStatement: '2026-12',
  notes: '',
  ...fields,
})

describe('rewritePurchase', () => {
  it('splits a new purchase into installments that share a group', () => {
    const group = rewritePurchase(purchase(), [])
    expect(group.map((t) => [t.installment?.number, t.statementMonth, t.amount])).toEqual([
      [1, '2026-12', 10000],
      [2, '2027-01', 10000],
      [3, '2027-02', 10000],
    ])
    expect(new Set(group.map((t) => t.installment?.groupId)).size).toBe(1)
    expect(new Set(group.map((t) => t.id)).size).toBe(3)
  })

  it('keeps the ids of installments that remain and deletes the extra ones', () => {
    const before = rewritePurchase(purchase(), [])
    const after = rewritePurchase(purchase({ count: 2 }), before)
    expect(after.filter((t) => !t.deleted).map((t) => t.id)).toEqual([before[0].id, before[1].id])
    expect(after.filter((t) => t.deleted).map((t) => t.id)).toEqual([before[2].id])
    expect(after.filter((t) => !t.deleted).map((t) => t.amount)).toEqual([15000, 15000])
  })

  it('turns a single transaction into the first installment, keeping its id', () => {
    const [single] = rewritePurchase(purchase({ count: 1 }), [])
    expect(single.installment).toBeUndefined()
    const split = rewritePurchase(purchase(), [single])
    expect(split[0].id).toBe(single.id)
    expect(split.map((t) => t.installment?.number)).toEqual([1, 2, 3])
  })

  it('drops the installment details when paid in full again', () => {
    const before = rewritePurchase(purchase(), [])
    const [paidInFull, ...rest] = rewritePurchase(purchase({ count: 1 }), before)
    expect(paidInFull.installment).toBeUndefined()
    expect(paidInFull.amount).toBe(30000)
    expect(rest.every((t) => t.deleted)).toBe(true)
  })
})
