import { newSyncable, touch } from '@/domain/merge'
import { isPaymentOf } from '@/modules/cards/statements'
import type { Transaction } from './types'

/** The transfer that pays a statement: the account it left, the amount and its description. */
export interface StatementPayment {
  accountId: string
  amount: number
  description: string
}

/**
 * The transfers to write for a card statement's payment. A `payment` updates the transfer that pays it,
 * or creates one, dated `paidAt`; null deletes every transfer paying it; undefined changes nothing.
 * A statement paid in parts (several transfers) is left alone: one of them can't stand for the whole.
 */
export function paymentWrites(
  transactions: Transaction[],
  cardId: string,
  month: string,
  paidAt: string,
  payment: StatementPayment | null | undefined,
): Transaction[] {
  const paidBy = transactions.filter((t) => isPaymentOf(t, cardId, month))
  if (payment === null) return paidBy.map((t) => touch(t, { deleted: true }))
  if (!payment || paidBy.length > 1) return []
  const fields = { amount: payment.amount, date: paidAt, accountId: payment.accountId }
  if (paidBy.length) return [touch(paidBy[0], fields)]
  return [
    {
      ...newSyncable(),
      ...fields,
      kind: 'transfer',
      description: payment.description,
      category: 'other',
      toAccountId: cardId,
      paysStatement: month,
      notes: '',
    },
  ]
}

/**
 * What deleting an account does to the transactions: those that went through it are deleted, but a
 * transfer stays with the other account, now coming from (or going to) one not tracked here. A transfer
 * left with no account on either side is deleted too.
 */
export function accountRemoval(transactions: Transaction[], accountId: string): Transaction[] {
  return transactions.flatMap((t) => {
    const from = t.accountId === accountId
    const to = t.kind === 'transfer' && t.toAccountId === accountId
    if (!from && !to) return []
    const other = from ? t.toAccountId : t.accountId
    if (t.kind !== 'transfer' || !other) return [touch(t, { deleted: true })]
    return [touch(t, from ? { accountId: '' } : { toAccountId: '', paysStatement: undefined })]
  })
}
