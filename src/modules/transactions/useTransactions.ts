import { useCallback, useMemo } from 'react'
import { newSyncable, touch } from '@/domain/merge'
import type { Attachment } from '@/domain/types'
import { useAttachments } from '@/storage/useAttachments'
import { useCollection } from '@/storage/useCollection'
import { rewritePurchase } from './purchases'
import type { PurchaseInput, Statement, Transaction, TransactionInput, TransactionsData } from './types'

const EMPTY: TransactionsData = { transactions: [], statements: [] }

export type StatementInput = Pick<Statement, 'amount' | 'paidAt' | 'notes'>

/** Transactions and card statements: the `transactions` collection. Call once per screen and pass it down. */
export function useTransactions() {
  const { data, loading, save } = useCollection('transactions', EMPTY)
  const attachments = useAttachments('transactions')

  const live = useMemo(
    () => ({
      transactions: (data?.transactions ?? [])
        .filter((t) => !t.deleted)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
      statements: (data?.statements ?? []).filter((s) => !s.deleted),
    }),
    [data],
  )

  /** The other installments of the same purchase, itself included. */
  const groupOf = useCallback(
    (transaction: Transaction) =>
      transaction.installment
        ? live.transactions.filter((t) => t.installment?.groupId === transaction.installment!.groupId)
        : [transaction],
    [live],
  )

  /** Saves a purchase as one transaction per installment; editing rewrites its whole group. */
  const savePurchase = useCallback(
    (input: PurchaseInput, existing?: Transaction) => save({ transactions: rewritePurchase(input, existing ? groupOf(existing) : []) }),
    [save, groupOf],
  )

  /**
   * Creates or updates one transaction that is not split in installments (a paid bill, a salary);
   * uploads new files first and trashes removed ones after.
   */
  const saveTransaction = useCallback(
    async (input: TransactionInput, existing?: Transaction, newFiles: File[] = [], removed: Attachment[] = []) => {
      const uploaded = newFiles.length ? await attachments.upload(newFiles) : []
      if (uploaded === null) return false
      const removedIds = new Set(removed.map((a) => a.id))
      const kept = (existing?.attachments ?? []).filter((a) => !removedIds.has(a.id))
      const next = { ...input, attachments: [...kept, ...uploaded] }
      const ok = await save({ transactions: [existing ? touch(existing, next) : { ...newSyncable(), ...next }] })
      if (ok && removed.length) await attachments.trash(removed)
      return ok
    },
    [save, attachments],
  )

  const updateTransaction = useCallback(
    (transaction: Transaction, changes: Partial<TransactionInput>) => save({ transactions: [touch(transaction, changes)] }),
    [save],
  )

  /** Deletes transactions with their files. */
  const deleteTransactions = useCallback(
    async (list: Transaction[]) => {
      if (!list.length) return true
      const ok = await save({ transactions: list.map((t) => touch(t, { deleted: true })) })
      if (ok) await attachments.trash(list.flatMap((t) => t.attachments ?? []))
      return ok
    },
    [save, attachments],
  )

  /** Deletes a transaction, or every installment of its purchase, with their files. */
  const deleteTransaction = useCallback((transaction: Transaction) => deleteTransactions(groupOf(transaction)), [deleteTransactions, groupOf])

  /** Changes the category of a transaction and the rest of its purchase. */
  const setCategory = useCallback(
    (transaction: Transaction, category: Transaction['category']) =>
      save({ transactions: groupOf(transaction).map((t) => touch(t, { category })) }),
    [save, groupOf],
  )

  const statementRecord = useCallback(
    (cardId: string, month: string) =>
      live.statements.filter((s) => s.cardId === cardId && s.month === month).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0],
    [live],
  )

  /** Creates or updates a statement's record; uploads new files first and trashes removed ones after. */
  const saveStatement = useCallback(
    async (cardId: string, month: string, input: StatementInput, newFiles: File[] = [], removed: Attachment[] = []) => {
      const uploaded = newFiles.length ? await attachments.upload(newFiles) : []
      if (uploaded === null) return false
      const existing = statementRecord(cardId, month)
      const removedIds = new Set(removed.map((a) => a.id))
      const kept = (existing?.attachments ?? []).filter((a) => !removedIds.has(a.id))
      const next = { ...input, attachments: [...kept, ...uploaded] }
      const ok = await save({ statements: [existing ? touch(existing, next) : { ...newSyncable(), cardId, month, ...next }] })
      if (ok && removed.length) await attachments.trash(removed)
      return ok
    },
    [save, attachments, statementRecord],
  )

  /**
   * Saves an imported statement in one write: its purchases and, with `amount`, the total the bank
   * charged (keeping whether it was paid, its notes and its files).
   */
  const importStatement = useCallback(
    (cardId: string, month: string, inputs: PurchaseInput[], amount: number | null) => {
      const existing = statementRecord(cardId, month)
      const statements: Statement[] =
        amount === null
          ? []
          : [existing ? touch(existing, { amount }) : { ...newSyncable(), cardId, month, amount, paidAt: '', notes: '', attachments: [] }]
      const transactions = inputs.flatMap((input) => rewritePurchase(input, []))
      return save({ transactions, statements })
    },
    [save, statementRecord],
  )

  /** Removes everything that went through an account, for when the account itself is deleted. */
  const deleteForAccount = useCallback(
    async (accountId: string) => {
      const records = live.statements.filter((s) => s.cardId === accountId)
      const transactions = live.transactions.filter((t) => t.accountId === accountId)
      if (!records.length && !transactions.length) return true
      const ok = await save({
        transactions: transactions.map((t) => touch(t, { deleted: true })),
        statements: records.map((s) => touch(s, { deleted: true })),
      })
      if (ok) await attachments.trash([...records.flatMap((s) => s.attachments), ...transactions.flatMap((t) => t.attachments ?? [])])
      return ok
    },
    [save, live, attachments],
  )

  return {
    loading,
    transactions: live.transactions,
    statements: live.statements,
    groupOf,
    savePurchase,
    saveTransaction,
    updateTransaction,
    deleteTransaction,
    deleteTransactions,
    setCategory,
    saveStatement,
    importStatement,
    deleteForAccount,
  }
}

export type TransactionsApi = ReturnType<typeof useTransactions>
