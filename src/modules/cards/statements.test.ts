import { describe, expect, it } from 'vitest'
import type { Account } from '@/modules/finance/types'
import type { Recurring } from '@/modules/recurring/types'
import type { Statement, Transaction } from '@/modules/transactions/types'
import { buildStatement, chargesIn, closingDate, firstStatementMonth, splitPurchase, statementPaidOn, statementSpendMonth } from './statements'

const days = (dueDay: number, closingDay: number) => ({ dueDay, closingDay })

describe('firstStatementMonth', () => {
  it('moves a purchase on the closing day to the next statement', () => {
    expect(firstStatementMonth(days(10, 3), '2026-11-02')).toBe('2026-11')
    expect(firstStatementMonth(days(10, 3), '2026-11-03')).toBe('2026-12')
  })

  it('is due the month after closing when the due day comes first', () => {
    expect(firstStatementMonth(days(5, 28), '2026-11-15')).toBe('2026-12')
    expect(firstStatementMonth(days(5, 28), '2026-12-28')).toBe('2027-02')
  })

  it('counts from the due day without a closing day', () => {
    expect(firstStatementMonth(days(10, 0), '2026-11-09')).toBe('2026-11')
    expect(firstStatementMonth(days(10, 0), '2026-11-10')).toBe('2026-12')
  })
})

describe('closingDate and statementSpendMonth', () => {
  it('closes in the due month or the one before', () => {
    expect(closingDate(days(15, 8), '2027-01')).toBe('2027-01-08')
    expect(closingDate(days(5, 28), '2027-01')).toBe('2026-12-28')
  })

  it('puts the spending in the month most of the days fall in', () => {
    // Closes on the 8th: the statement covers 08/12 to 07/01, mostly December
    expect(statementSpendMonth(days(15, 8), '2027-01')).toBe('2026-12')
    // Closes on the 28th: covers 28/11 to 27/12, mostly December
    expect(statementSpendMonth(days(5, 28), '2027-01')).toBe('2026-12')
  })
})

describe('splitPurchase', () => {
  const input = {
    kind: 'expense' as const,
    description: 'TV',
    category: 'home' as const,
    accountId: 'card',
    amount: 1000,
    date: '2026-01-31',
    count: 3,
    firstStatement: '2026-02',
    notes: '',
  }

  it('makes one transaction per installment, the first with the leftover cents', () => {
    const parts = splitPurchase(input, 'g')
    expect(parts.map((p) => p.amount)).toEqual([334, 333, 333])
    expect(parts.map((p) => p.statementMonth)).toEqual(['2026-02', '2026-03', '2026-04'])
    expect(parts.map((p) => p.installment?.number)).toEqual([1, 2, 3])
  })

  it('dates each installment in its month, clamped to short months', () => {
    expect(splitPurchase(input, 'g').map((p) => p.date)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31'])
  })

  it('has no installment info when paid in full', () => {
    expect(splitPurchase({ ...input, count: 1 }, 'g')[0].installment).toBeUndefined()
  })
})

describe('buildStatement', () => {
  const card = { id: 'card', type: 'creditCard', card: { dueDay: 15, closingDay: 8, lastDigits: '', limit: 0 } } as Account
  const tx = (amount: number, kind: Transaction['kind'] = 'expense', statementMonth = '2027-01') =>
    ({ id: `${amount}`, kind, amount, date: '2026-12-10', description: '', category: 'other', accountId: 'card', statementMonth, notes: '', updatedAt: '' }) as Transaction
  const transactions = [tx(10000), tx(2500), tx(500, 'income'), tx(9999, 'expense', '2027-02')]

  it('adds up purchases minus credits in that statement', () => {
    const s = buildStatement(card, '2027-01', transactions, [], [], '2026-12-20')
    expect(s.itemized).toBe(12000)
    expect(s.amount).toBe(12000)
    expect(s.status).toBe('open')
  })

  it('uses the entered total and reports what is not itemized', () => {
    const record = { cardId: 'card', month: '2027-01', amount: 15000, paidAt: '', updatedAt: '1' } as Statement
    const s = buildStatement(card, '2027-01', transactions, [record], [], '2027-01-10')
    expect(s.amount).toBe(15000)
    expect(s.unitemized).toBe(3000)
    expect(s.status).toBe('closed')
  })

  it('adds recurring charges on the card, unless a transaction was entered for them', () => {
    const netflix = { id: 'netflix', kind: 'expense', amount: 4490, frequency: 'monthly', startDate: '2026-01-20', endDate: '', accountId: 'card' } as Recurring
    expect(buildStatement(card, '2027-01', transactions, [], [netflix], '2026-12-20').itemized).toBe(16490)
    // A price change entered for that charge replaces it
    const entered = { ...tx(5590), id: 'n', recurring: { id: 'netflix', date: '2026-12-20' } }
    const s = buildStatement(card, '2027-01', [...transactions, entered], [], [netflix], '2026-12-20')
    expect(s.charges).toEqual([])
    expect(s.itemized).toBe(17590)
  })

  it('is overdue after the due date until paid', () => {
    expect(buildStatement(card, '2027-01', [], [], [], '2027-01-16').status).toBe('overdue')
    const paid = { cardId: 'card', month: '2027-01', amount: 0, paidAt: '2027-01-15', updatedAt: '1' } as Statement
    expect(buildStatement(card, '2027-01', [], [paid], [], '2027-01-16').status).toBe('paid')
  })

  it('is paid by a transfer to the card for that statement', () => {
    const payment = { ...tx(12000, 'transfer', ''), id: 'pay', accountId: 'checking', toAccountId: 'card', paysStatement: '2027-01', date: '2027-01-14' }
    const s = buildStatement(card, '2027-01', [...transactions, payment], [], [], '2027-01-16')
    expect([s.status, s.paidAt, s.payment?.id, s.itemized]).toEqual(['paid', '2027-01-14', 'pay', 12000])
    expect(buildStatement(card, '2027-02', [...transactions, payment], [], [], '2027-02-16').status).toBe('overdue')
  })
})

describe('statementPaidOn', () => {
  // Closes on the 8th, due on the 15th
  const card = days(15, 8)

  it('picks the last statement closed by the payment date', () => {
    expect(statementPaidOn(card, '2026-12-12')).toBe('2026-12')
    expect(statementPaidOn(card, '2026-12-15')).toBe('2026-12')
  })

  it('picks the open one when the closed one is already paid and past due', () => {
    expect(statementPaidOn(card, '2026-12-05')).toBe('2026-11')
    expect(statementPaidOn(card, '2026-12-05', (m) => m === '2026-11')).toBe('2026-12')
  })

  it('keeps a second payment before the due date on the closed one', () => {
    expect(statementPaidOn(card, '2026-12-11', (m) => m === '2026-12')).toBe('2026-12')
  })
})

describe('chargesIn', () => {
  const days = { dueDay: 15, closingDay: 8 }
  const yearly = { startDate: '2026-01-07', frequency: 'yearly', endDate: '' } as const

  it('places each charge in the statement its date falls in', () => {
    // 07/01 is before closing on the 8th: January's statement; 07/01/2027 again a year later
    expect(chargesIn(yearly, days, '2026-01')).toEqual(['2026-01-07'])
    expect(chargesIn(yearly, days, '2026-02')).toEqual([])
    expect(chargesIn(yearly, days, '2027-01')).toEqual(['2027-01-07'])
  })

  it('stops at the end date', () => {
    expect(chargesIn({ ...yearly, endDate: '2026-12-31' }, days, '2027-01')).toEqual([])
  })
})
