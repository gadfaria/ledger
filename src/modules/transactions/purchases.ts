import { newSyncable, touch } from '@/domain/merge'
import { splitPurchase } from '@/modules/cards/statements'
import type { PurchaseInput, Transaction } from './types'

/**
 * A purchase written over its current installments (`group`, empty for a new one): one transaction per
 * installment. Installments that still exist keep their ids, so an edit merges in place; extra ones come back deleted.
 */
export function rewritePurchase(input: PurchaseInput, group: Transaction[]): Transaction[] {
  const groupId = group.find((t) => t.installment)?.installment?.groupId ?? crypto.randomUUID()
  const byNumber = new Map(group.map((t) => [t.installment?.number ?? 1, t]))
  const kept = splitPurchase(input, groupId).map((part, i) => {
    const previous = byNumber.get(i + 1)
    byNumber.delete(i + 1)
    return previous ? touch(previous, part) : { ...newSyncable(), ...part }
  })
  const removed = [...byNumber.values()].map((t) => touch(t, { deleted: true }))
  return [...kept, ...removed]
}
