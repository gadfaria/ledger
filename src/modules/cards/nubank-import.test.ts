import { describe, expect, it } from 'vitest'
import type { Recurring } from '@/modules/recurring/types'
import type { Transaction } from '@/modules/transactions/types'
import {
  findDuplicates,
  guessStatementMonth,
  learnCategories,
  markRecurring,
  parseNubankCsv,
  statementTotal,
  suggestCategory,
  toPurchase,
} from './nubank-import'

const CSV = `date,title,amount
2026-12-02,Pão de Açúcar,487.32
2026-11-20,Mercado Livre - Parcela 2/3,133.00
2026-12-05,Pagamento recebido,-2300.00
2026-12-06,Estorno Uber,-12.50
2026-12-07,"Restaurante, Bar e Cia",86.40
2026-12-03,Netflix.Com,44.90
`

const syncable = { createdAt: '', updatedAt: '2026-01-01T00:00:00Z', deleted: false }
const tx = (fields: Partial<Transaction>): Transaction => ({
  ...syncable,
  id: 'x',
  kind: 'expense',
  amount: 0,
  date: '',
  description: '',
  category: 'other',
  accountId: 'card',
  statementMonth: '2027-01',
  notes: '',
  ...fields,
})
const card = { dueDay: 15, closingDay: 8 }

describe('parseNubankCsv', () => {
  const { rows, errors } = parseNubankCsv(CSV)

  it('reads every line, quoted commas included', () => {
    expect(errors).toEqual([])
    expect(rows.map((r) => r.description)).toEqual([
      'Pão de Açúcar',
      'Mercado Livre',
      'Pagamento recebido',
      'Estorno Uber',
      'Restaurante, Bar e Cia',
      'Netflix.Com',
    ])
  })

  it('reads amounts in cents and the installment suffix', () => {
    expect(rows[0].amount).toBe(48732)
    expect(rows[1].installment).toEqual({ number: 2, count: 3 })
  })

  it('tells purchases, payments and credits apart', () => {
    expect(rows.map((r) => r.kind)).toEqual(['purchase', 'purchase', 'payment', 'credit', 'purchase', 'purchase'])
  })

  it('accepts Portuguese headers, semicolons and Brazilian dates', () => {
    const result = parseNubankCsv('Data;Descrição;Valor\n02/12/2026;Uber;23,45\n')
    expect(result.rows[0]).toMatchObject({ date: '2026-12-02', description: 'Uber', amount: 2345 })
  })

  it('refuses files without the expected columns', () => {
    expect(parseNubankCsv('foo,bar\n1,2').errors).toHaveLength(1)
  })

  it('reports unreadable lines and keeps the rest', () => {
    const result = parseNubankCsv('date,title,amount\nontem,Uber,10\n2026-12-01,Uber,10\n')
    expect(result.rows).toHaveLength(1)
    expect(result.errors[0]).toContain('Linha 2')
  })

  it('sums the statement without the payment of the previous one', () => {
    expect(statementTotal(rows)).toBe(48732 + 13300 - 1250 + 8640 + 4490)
  })
})

describe('suggestCategory', () => {
  it('uses keyword rules, with Mercado Livre before mercado', () => {
    const none = new Map()
    expect(suggestCategory('Mercado Livre', none)).toBe('shopping')
    expect(suggestCategory('Pão de Açúcar', none)).toBe('groceries')
    expect(suggestCategory('Uber *Trip', none)).toBe('rides')
    expect(suggestCategory('Posto Ipiranga', none)).toBe('fuel')
    expect(suggestCategory('Netflix.Com', none)).toBe('streaming')
    expect(suggestCategory('Loja Qualquer', none)).toBe('other')
  })

  it('prefers the category used before for the same merchant', () => {
    const learned = learnCategories([tx({ id: '1', description: 'Uber *Trip', category: 'car' })])
    expect(suggestCategory('Uber *Trip Help', learned)).toBe('car')
  })
})

describe('installments and duplicates', () => {
  const { rows } = parseNubankCsv(CSV)

  it('rebuilds an installment purchase from "Parcela k/n"', () => {
    expect(toPurchase(rows[1], 'card', '2027-01', 'shopping')).toMatchObject({ kind: 'expense', amount: 39900, count: 3, firstStatement: '2026-12' })
  })

  it('turns credits into money in', () => {
    expect(toPurchase(rows[3], 'card', '2027-01', 'refund')).toMatchObject({ kind: 'income', amount: 1250, count: 1 })
  })

  it('finds transactions already in the statement, once each', () => {
    const existing = [
      tx({ id: 'a', description: 'Mercado Livre', amount: 13300, date: '2026-12-20', installment: { number: 2, count: 3, groupId: 'g', purchaseDate: '2026-11-20' } }),
      tx({ id: 'b', description: 'Pao de Acucar', amount: 48732, date: '2026-12-02' }),
      tx({ id: 'c', description: 'Restaurante', amount: 8640, date: '2026-12-07', accountId: 'other' }),
      tx({ id: 'd', description: 'Estorno Uber', amount: 1250, date: '2026-12-06', kind: 'income' }),
    ]
    const twice = [...rows, { ...rows[0], line: 99 }]
    expect([...findDuplicates(twice, existing, 'card', '2027-01')].sort((a, b) => a - b)).toEqual([2, 3, 5])
  })
})

describe('markRecurring', () => {
  const netflix = { ...syncable, id: 's', kind: 'expense', name: 'Netflix', amount: 4490, accountId: 'card', startDate: '2026-01-03', endDate: '' } as Recurring
  const { rows } = parseNubankCsv(CSV)

  it('flags charges of recurring expenses tracked on the card', () => {
    expect(markRecurring(rows, [netflix], 'card').at(-1)?.kind).toBe('recurring')
    expect(markRecurring(rows, [netflix], 'other').at(-1)?.kind).toBe('purchase')
  })

  it('ignores charges after it ended', () => {
    expect(markRecurring(rows, [{ ...netflix, endDate: '2026-11-30' }], 'card').at(-1)?.kind).toBe('purchase')
  })
})

describe('guessStatementMonth', () => {
  it('reads the month from the file name, or from the newest purchase', () => {
    const { rows } = parseNubankCsv(CSV)
    expect(guessStatementMonth('Nubank_2027-01-15.csv', rows, card)).toBe('2027-01')
    // Newest one-off purchase on Dec 7, before closing on the 8th: due in December.
    expect(guessStatementMonth('fatura.csv', rows, card)).toBe('2026-12')
  })
})
