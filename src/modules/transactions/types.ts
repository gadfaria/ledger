import type { CategoryId } from '@/domain/categories'
import type { Attachment, Syncable } from '@/domain/types'

export type TransactionKind = 'expense' | 'income'

/** Money that came in or went out: a card purchase, a Pix, a refund… */
export interface Transaction extends Syncable {
  kind: TransactionKind
  /** In cents, always positive: `kind` says which way it went */
  amount: number
  /** YYYY-MM-DD. An installment is dated in the month it is charged: the purchase date moved `number - 1` months. */
  date: string
  description: string
  category: CategoryId
  /** The account it went through (a bank account or a credit card), or empty */
  accountId: string
  /** On cards: the statement it is charged in, as the month that statement is due (YYYY-MM) */
  statementMonth?: string
  /** Set when a purchase was split: every installment is its own transaction, sharing `groupId` */
  installment?: Installment
  notes: string
}

export interface Installment {
  /** From 1 */
  number: number
  count: number
  groupId: string
  /** YYYY-MM-DD the purchase was made */
  purchaseDate: string
}

/**
 * What is stored about a card statement besides its transactions: the total the bank charged,
 * when known, and when it was paid. A statement with no record is open and adds up its transactions.
 */
export interface Statement extends Syncable {
  /** The card (a creditCard account id) */
  cardId: string
  /** YYYY-MM the statement is due */
  month: string
  /** The total as the bank shows it, in cents; 0 to use the sum of its transactions */
  amount: number
  /** YYYY-MM-DD when paid, empty while unpaid */
  paidAt: string
  notes: string
  attachments: Attachment[]
}

export type TransactionsData = {
  transactions: Transaction[]
  statements: Statement[]
}

export type TransactionInput = Omit<Transaction, keyof Syncable>

/** A purchase as the form and the import see it; split into one transaction per installment when saved. */
export interface PurchaseInput {
  kind: TransactionKind
  description: string
  category: CategoryId
  accountId: string
  /** Total in cents */
  amount: number
  /** YYYY-MM-DD */
  date: string
  /** 1 when paid in full */
  count: number
  /** On cards: the statement of the first installment (YYYY-MM) */
  firstStatement?: string
  notes: string
}
