import { addMonths, formatMonth, shiftMonth } from '@/lib/format'
import { chargesInMonth, type Subscription } from './subscription-types'
import { BILL_CATEGORIES, installmentIn, isCard, PURCHASE_CATEGORIES, statementSpendMonth, type Bill, type CardPurchase } from './types'
import type { MonthRow } from './useBills'

export type Source = 'bills' | 'cards' | 'subscriptions'

/** One line of the month's spending. */
export interface Entry {
  key: string
  date: string
  description: string
  /** Where it is paid: "Conta", the card's name or the subscription's payment method */
  origin: string
  category: string
  amount: number
  source: Source
  /** e.g. "3/10" or "estimado" */
  note?: string
  estimated?: boolean
  /** The part of a statement with no purchases behind it: it has no real date */
  undated?: boolean
}

/**
 * Everything spent in a month: bills due in it, card purchases made in it (an installment purchase
 * adds one installment to each month from its date), subscriptions charged in it, and the part of
 * card statements not covered by registered purchases, in the month most of that statement was spent.
 */
export function monthEntries(
  monthRows: (month: string) => MonthRow[],
  bills: Bill[],
  purchases: CardPurchase[],
  subscriptions: Subscription[],
  month: string,
): Entry[] {
  const entries: Entry[] = []
  const cards = new Map(bills.filter(isCard).map((bill) => [bill.id, bill]))

  for (const row of monthRows(month)) {
    if (isCard(row.bill)) continue
    entries.push({
      key: row.bill.id,
      date: row.dueDate,
      description: row.bill.name,
      origin: 'Conta',
      category: BILL_CATEGORIES[row.bill.category],
      amount: row.amount,
      source: 'bills',
      note: row.estimated ? 'estimado' : undefined,
      estimated: row.estimated,
    })
  }

  for (const purchase of purchases) {
    const card = cards.get(purchase.cardId)
    const installment = card && installmentIn({ ...purchase, firstMonth: purchase.date.slice(0, 7) }, month)
    if (!card || !installment) continue
    entries.push({
      key: `${purchase.id}-${installment.number}`,
      date: addMonths(purchase.date, installment.number - 1),
      description: purchase.description,
      origin: card.name,
      category: PURCHASE_CATEGORIES[purchase.category ?? 'other'],
      amount: installment.amount,
      source: 'cards',
      note: purchase.installments > 1 ? `${installment.number}/${purchase.installments}` : undefined,
    })
  }

  for (const subscription of subscriptions) {
    const card = subscription.cardId ? cards.get(subscription.cardId) : undefined
    for (const date of chargesInMonth(subscription, month)) {
      entries.push({
        key: `${subscription.id}-${date}`,
        date,
        description: subscription.name,
        origin: card?.name ?? (subscription.paymentMethod || 'Assinatura'),
        category: 'Assinaturas',
        amount: subscription.amount,
        source: card ? 'cards' : 'subscriptions',
      })
    }
  }

  // A statement is due up to two months after most of it was spent
  const statements = [month, shiftMonth(month, 1), shiftMonth(month, 2)].flatMap(monthRows)
  for (const row of statements) {
    if (!isCard(row.bill) || statementSpendMonth(row.bill, row.dueDate.slice(0, 7)) !== month) continue
    const itemized = [...row.purchases.map((p) => p.amount), ...row.charges.map((c) => c.subscription.amount)].reduce((s, a) => s + a, 0)
    const rest = row.amount - itemized
    if (rest === 0) continue
    entries.push({
      key: `${row.bill.id}-${row.dueDate}-rest`,
      date: `${month}-01`,
      description: rest > 0 ? 'Gastos não lançados' : 'Ajuste da fatura',
      origin: `${row.bill.name} · fatura de ${formatMonth(row.dueDate.slice(0, 7), true)}`,
      category: 'Não detalhado',
      amount: rest,
      source: 'cards',
      note: row.estimated ? 'estimado' : undefined,
      estimated: row.estimated,
      undated: true,
    })
  }

  return entries.sort((a, b) => a.date.localeCompare(b.date) || a.description.localeCompare(b.description))
}
