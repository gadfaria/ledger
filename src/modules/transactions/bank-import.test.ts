import { describe, expect, it } from 'vitest'
import { decodeText } from '@/lib/csv'
import type { Account } from '@/modules/finance/types'
import type { Recurring } from '@/modules/recurring/types'
import { bankWrite, cleanDescription, findBankDuplicates, parseBankCsv, parseBankFile, suggestRows, type BankContext, type BankRow } from './bank-import'
import type { Transaction } from './types'

const NUBANK_CSV = `Data,Valor,Identificador,Descrição
01/12/2026,-45.90,a1,Compra no débito - PADARIA REAL
02/12/2026,-150.00,a2,"Transferência enviada pelo Pix - MARIA DA SILVA - •••.123.456-•• - NU PAGAMENTOS - IP (0260) Agência: 1 Conta: 1234567-8"
05/12/2026,8500.00,a3,Transferência recebida - EMPRESA LTDA - 12.345.678/0001-90
08/12/2026,-2300.00,a4,Pagamento de fatura
`

const OFX = `OFXHEADER:100
DATA:OFXSGML
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261203120000[-3:BRT]
<TRNAMT>-89.9
<FITID>f1
<NAME>ENEL
<MEMO>Pagamento de boleto efetuado - ENEL &amp; CIA
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261210
<TRNAMT>1200.00
<FITID>f2
<MEMO>Resgate RDB
<STMTTRN>
<DTPOSTED>sem data
</BANKTRANLIST>
<LEDGERBAL><BALAMT>5432.10<DTASOF>20261212000000</LEDGERBAL>
</STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`

const syncable = { createdAt: '', updatedAt: '2026-01-01T00:00:00Z', deleted: false }
const account = (id: string, institution: string, type: Account['type'], fields: Partial<Account> = {}): Account => ({
  ...syncable,
  id,
  institution,
  name: id,
  type,
  ...fields,
})
const checking = account('checking', 'Nubank', 'checking')
const card = account('card', 'Nubank', 'creditCard', { card: { dueDay: 15, closingDay: 8, lastDigits: '', limit: 0 } })
const rdb = account('rdb', 'Nubank', 'investment')
const tx = (id: string, fields: Partial<Transaction>): Transaction => ({
  ...syncable,
  id,
  kind: 'expense',
  amount: 0,
  date: '2026-12-01',
  description: '',
  category: 'other',
  accountId: checking.id,
  notes: '',
  ...fields,
})
const row = (line: number, date: string, amount: number, memo: string, externalId?: string): BankRow => ({
  line,
  date,
  memo,
  description: cleanDescription(memo),
  amount,
  externalId,
})
const rent: Recurring = {
  ...syncable,
  id: 'rent',
  kind: 'expense',
  name: 'Aluguel',
  category: 'rent',
  amount: 280000,
  variable: false,
  frequency: 'monthly',
  startDate: '2026-01-05',
  endDate: '',
  accountId: checking.id,
  url: '',
  notes: '',
}
const context = (fields: Partial<BankContext> = {}): BankContext => ({
  account: checking,
  accounts: [checking, card, rdb],
  transactions: [],
  recurring: [],
  isStatementPaid: () => false,
  ...fields,
})
const noLearning = { expense: new Map(), income: new Map() }

describe('parseBankCsv', () => {
  it('reads a Nubank account statement, with ids and signed cents', () => {
    const { rows, errors } = parseBankCsv(NUBANK_CSV)
    expect(errors).toEqual([])
    expect(rows.map((r) => [r.line, r.date, r.amount, r.externalId])).toEqual([
      [2, '2026-12-01', -4590, 'a1'],
      [3, '2026-12-02', -15000, 'a2'],
      [4, '2026-12-05', 850000, 'a3'],
      [5, '2026-12-08', -230000, 'a4'],
    ])
  })

  it('keeps who was paid, without the bank prefix and account details', () => {
    expect(parseBankCsv(NUBANK_CSV).rows.map((r) => r.description)).toEqual(['PADARIA REAL', 'MARIA DA SILVA', 'EMPRESA LTDA', 'Pagamento de fatura'])
    expect(cleanDescription('Compra no débito - 99 TAXI')).toBe('99 TAXI')
    expect(cleanDescription('Mercado - Loja 2')).toBe('Mercado - Loja 2')
  })

  it('skips lines above the header and reads Brazilian amounts', () => {
    const csv = 'Extrato Conta Corrente\nConta ;12345\n\nData Lançamento;Histórico;Valor;Saldo\n03/12/2026;Pix recebido - JOÃO;1.234,56;2.000,00\n04/12/26;Tarifa;-0,00;0\n'
    const { rows, errors } = parseBankCsv(csv)
    expect(errors).toEqual([])
    expect(rows.map((r) => [r.line, r.date, r.description, r.amount])).toEqual([[5, '2026-12-03', 'JOÃO', 123456]])
  })

  it('refuses files without date and amount columns, and reports unreadable lines', () => {
    expect(parseBankCsv('nome,idade\na,1').errors).toHaveLength(1)
    const { rows, errors } = parseBankCsv('Data,Valor,Descrição\n32/13/2026,-1.00,x\n01/12/2026,-1.00,ok')
    expect([rows.length, errors.length]).toEqual([1, 1])
  })
})

describe('parseOfx', () => {
  it('reads SGML entries without closing tags, the balance, and names joined to memos', () => {
    const { rows, errors, balance } = parseBankFile(OFX)
    expect(rows.map((r) => [r.date, r.amount, r.memo, r.description, r.externalId])).toEqual([
      ['2026-12-03', -8990, 'Pagamento de boleto efetuado - ENEL & CIA', 'ENEL & CIA', 'f1'],
      ['2026-12-10', 120000, 'Resgate RDB', 'Resgate RDB', 'f2'],
    ])
    expect(errors).toEqual(['Lançamento 3: não foi possível ler.'])
    expect(balance).toEqual({ amount: 543210, date: '2026-12-12' })
  })

  it('reads Windows-1252 files', () => {
    expect(decodeText(new Uint8Array([0x41, 0xe7, 0xe3, 0x6f]).buffer)).toBe('Ação')
  })
})

describe('suggestRows', () => {
  it('turns a card bill payment into a transfer paying the statement closed by then', () => {
    const rows = [row(1, '2026-11-12', -100000, 'Pagamento de fatura'), row(2, '2026-12-12', -230000, 'Pagamento de fatura')]
    const s = suggestRows(rows, context(), noLearning)
    expect([1, 2].map((l) => [s.get(l)?.kind, s.get(l)?.otherAccountId, s.get(l)?.paysStatement])).toEqual([
      ['transfer', 'card', '2026-11'],
      ['transfer', 'card', '2026-12'],
    ])
  })

  it('pays the open statement when the closed one is already paid', () => {
    const s = suggestRows([row(1, '2026-12-05', -50000, 'Pagamento de fatura')], context({ isStatementPaid: (_, m) => m === '2026-11' }), noLearning)
    expect(s.get(1)?.paysStatement).toBe('2026-12')
  })

  it('moves investments to the investment account of the same bank', () => {
    const s = suggestRows([row(1, '2026-12-01', -50000, 'Aplicação RDB'), row(2, '2026-12-02', 20000, 'Resgate RDB')], context(), noLearning)
    expect([s.get(1), s.get(2)].map((x) => [x?.kind, x?.otherAccountId, x?.note])).toEqual([
      ['transfer', 'rdb', 'Aplicação'],
      ['transfer', 'rdb', 'Resgate'],
    ])
    expect(suggestRows([row(1, '2026-12-01', -50000, 'Aplicação RDB')], context({ accounts: [checking] }), noLearning).get(1)?.otherAccountId).toBe('')
  })

  it('categorizes spending and income by what was learned, then by keywords', () => {
    const rows = [row(1, '2026-12-01', -4590, 'Compra no débito - DROGASIL'), row(2, '2026-12-05', 850000, 'Transferência recebida - EMPRESA LTDA'), row(3, '2026-12-06', 300, 'Rendimento')]
    const learned = { expense: new Map(), income: new Map([['empresa ltda', 'salary' as const]]) }
    const s = suggestRows(rows, context(), learned)
    expect([1, 2, 3].map((l) => [s.get(l)?.kind, s.get(l)?.category])).toEqual([
      ['expense', 'health'],
      ['income', 'salary'],
      ['income', 'investmentIncome'],
    ])
  })

  it('matches a recurring bill by name or by its exact amount, once per occurrence', () => {
    const rows = [row(1, '2026-12-04', -280000, 'Transferência enviada pelo Pix - JOSÉ'), row(2, '2026-12-04', -280000, 'Transferência enviada pelo Pix - JOSÉ')]
    const s = suggestRows(rows, context({ recurring: [rent] }), noLearning)
    expect([s.get(1)?.recurring?.date, s.get(1)?.category, s.get(1)?.note]).toEqual(['2026-12-05', 'rent', 'Recorrente: Aluguel'])
    expect(s.get(2)?.recurring).toBeUndefined()
    const named = suggestRows([row(1, '2026-12-09', -270000, 'Aluguel dezembro')], context({ recurring: [rent] }), noLearning)
    expect(named.get(1)?.recurring?.date).toBe('2026-12-05')
  })

  it('matches a name by whole words only', () => {
    const light: Recurring = { ...rent, id: 'light', name: 'Luz (Enel)', category: 'electricity', amount: 22000, variable: true, startDate: '2026-01-15' }
    const enel = suggestRows([row(1, '2026-12-12', -21237, 'Pagamento de boleto efetuado - ENEL DISTRIBUICAO')], context({ recurring: [light] }), noLearning)
    expect(enel.get(1)?.recurring?.item.id).toBe('light')
    const luzia = suggestRows([row(1, '2026-12-14', -18000, 'Transferência enviada pelo Pix - LUZIA SANTOS')], context({ recurring: [light] }), noLearning)
    expect(luzia.get(1)?.recurring).toBeUndefined()
  })

  it('completes a bill entered ahead, and skips one already paid', () => {
    const pending = tx('p', { amount: 281000, date: '2026-12-05', pending: true, recurring: { id: 'rent', date: '2026-12-05' } })
    const s = suggestRows([row(1, '2026-12-05', -281000, 'Pix - JOSÉ')], context({ recurring: [rent], transactions: [pending] }), noLearning)
    expect(s.get(1)?.recurring?.pending?.id).toBe('p')
    const paid = { ...pending, pending: undefined, date: '2026-11-20' }
    expect(suggestRows([row(1, '2026-12-05', -280000, 'Pix - JOSÉ')], context({ recurring: [rent], transactions: [paid] }), noLearning).get(1)?.recurring).toBeUndefined()
  })
})

describe('findBankDuplicates', () => {
  it('matches the bank id first, then amount and direction within 3 days', () => {
    const existing = [
      tx('imported', { amount: 4590, date: '2026-12-01', externalId: 'a1' }),
      tx('typed', { amount: 15000, date: '2026-12-04' }),
      tx('payment', { kind: 'transfer', amount: 230000, date: '2026-12-08', toAccountId: 'card' }),
      tx('other account', { amount: 999, accountId: 'itau' }),
      tx('in', { kind: 'transfer', amount: 777, accountId: '', toAccountId: checking.id }),
    ]
    const rows = [
      row(1, '2026-12-01', -4590, 'x', 'a1'),
      row(2, '2026-12-02', -15000, 'y'),
      row(3, '2026-12-02', -15000, 'y again'),
      row(4, '2026-12-08', -230000, 'Pagamento de fatura'),
      row(5, '2026-12-01', -999, 'z'),
      row(6, '2026-12-01', 777, 'from savings'),
      row(7, '2026-12-01', -777, 'same amount, other way'),
    ]
    expect([...findBankDuplicates(rows, existing, checking.id)].sort()).toEqual([1, 2, 4, 6])
  })

  it('keeps a new line of the same amount from the next file, told apart by its bank id', () => {
    // Imported from the file up to the 10th; the next file starts on the 11th
    const fare = tx('fare', { amount: 500, date: '2026-12-10', externalId: 'm10' })
    expect(findBankDuplicates([row(1, '2026-12-11', -500, 'Metrô', 'm11')], [fare], checking.id).size).toBe(0)
    expect(findBankDuplicates([row(1, '2026-12-11', -500, 'Metrô')], [fare], checking.id).size).toBe(1)
  })
})

describe('bankWrite', () => {
  it('writes transfers from the account that lost the money', () => {
    const out = bankWrite(row(1, '2026-12-08', -230000, 'Pagamento de fatura', 'a4'), { kind: 'transfer', category: 'other', otherAccountId: 'card', paysStatement: '2026-12' }, checking.id)
    expect('input' in out && out.input).toMatchObject({ kind: 'transfer', amount: 230000, accountId: 'checking', toAccountId: 'card', paysStatement: '2026-12', externalId: 'a4' })
    const back = bankWrite(row(2, '2026-12-10', 120000, 'Resgate RDB'), { kind: 'transfer', category: 'other', otherAccountId: '' }, checking.id)
    expect('input' in back && [back.input.accountId, back.input.toAccountId, back.input.paysStatement]).toEqual(['', 'checking', undefined])
  })

  it('links spending to its recurring occurrence, or completes the one entered ahead', () => {
    const link = { item: rent, date: '2026-12-05' }
    const paid = bankWrite(row(1, '2026-12-04', -280000, 'Pix - JOSÉ'), { kind: 'expense', category: 'rent', otherAccountId: '', recurring: link }, checking.id)
    expect('input' in paid && [paid.input.description, paid.input.recurring]).toEqual(['Aluguel', { id: 'rent', date: '2026-12-05' }])
    const pending = tx('p', { pending: true, recurring: { id: 'rent', date: '2026-12-05' } })
    const done = bankWrite(row(1, '2026-12-04', -281000, 'Pix - JOSÉ', 'id'), { kind: 'expense', category: 'rent', otherAccountId: '', recurring: { ...link, pending } }, checking.id)
    expect('pending' in done && [done.pending.id, done.changes]).toEqual([
      'p',
      { amount: 281000, date: '2026-12-04', category: 'rent', accountId: 'checking', pending: undefined, externalId: 'id' },
    ])
  })
})
