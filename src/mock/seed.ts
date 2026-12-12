import { newSyncable } from '@/domain/merge'
import { SCHEMA_VERSION } from '@/domain/types'
import type { CategoryId } from '@/domain/categories'
import { addDays, addMonths, currentMonth, dayOfMonth, shiftMonth, today } from '@/lib/format'
import { buildStatement, firstStatementMonth, splitPurchase } from '@/modules/cards/statements'
import type { Bill, BillPayment, BillsData } from '@/modules/expenses/types'
import type { Subscription, SubscriptionsData } from '@/modules/expenses/subscription-types'
import type { Account, BalanceEntry, FinanceData, Investment } from '@/modules/finance/types'
import type { Statement, Transaction, TransactionsData } from '@/modules/transactions/types'

/** Example data for demo mode, dated relative to today so the current month always has something. */
export function seedCollections(): Record<string, object> {
  const finance = seedFinance()
  const account = (name: string) => finance.accounts.find((a) => a.name === name)!
  const checking = finance.accounts.find((a) => a.institution === 'Nubank' && a.type === 'checking')!
  const subscriptions = seedSubscriptions(account('Nubank'), account('Itaú Personnalité'))
  return {
    finance: { schemaVersion: SCHEMA_VERSION, ...finance },
    expenses: { schemaVersion: SCHEMA_VERSION, ...seedBills() },
    subscriptions: { schemaVersion: SCHEMA_VERSION, ...subscriptions },
    transactions: {
      schemaVersion: SCHEMA_VERSION,
      ...seedTransactions(account('Nubank'), account('Itaú Personnalité'), checking, subscriptions.subscriptions),
    },
  }
}

const reais = (value: number) => Math.round(value * 100)

function seedFinance(): FinanceData {
  const accounts: Account[] = []
  const balances: BalanceEntry[] = []
  const now = today()

  // Balance on the last day of each of the past 12 months, growing with some noise.
  function account(institution: string, name: string, type: Account['type'], start: number, growth: number, noise: number) {
    const a: Account = { ...newSyncable(), institution, name, type }
    accounts.push(a)
    for (let i = 12; i >= 0; i -= 1) {
      const month = shiftMonth(currentMonth(), -i)
      const date = i === 0 ? addDays(now, -2) : dayOfMonth(month, 31)
      const wobble = Math.sin(i * 1.7 + start) * noise
      balances.push({ ...newSyncable(), accountId: a.id, date, amount: reais(start + growth * (12 - i) + wobble) })
    }
  }

  account('Nubank', '', 'checking', 6_200, 150, 1_800)
  account('Nubank', 'Caixinha viagem', 'savings', 3_000, 400, 0)
  account('Itaú', '', 'checking', 2_400, -20, 900)
  account('XP Investimentos', '', 'investment', 48_000, 1_350, 600)
  account('Banco Inter', 'Reserva de emergência', 'savings', 18_000, 220, 0)
  account('Binance', '', 'crypto', 4_500, 180, 1_200)
  account('Brasilprev', 'PGBL', 'pension', 22_000, 500, 150)

  const investment = (
    fields: Pick<Investment, 'institution' | 'name' | 'kind' | 'amount' | 'investedAt' | 'maturity' | 'rate'> &
      Partial<Pick<Investment, 'redeemedAt' | 'redeemedAmount' | 'notes'>>,
  ): Investment => ({ ...newSyncable(), redeemedAt: '', redeemedAmount: 0, notes: '', ...fields })

  const investments: Investment[] = [
    investment({ institution: 'XP Investimentos', name: 'CDB Banco Master', kind: 'cdb', amount: reais(15_000), investedAt: addMonths(now, -14), maturity: addDays(now, 18), rate: '120% CDI' }),
    investment({ institution: 'XP Investimentos', name: 'LCI Banco Inter', kind: 'lci', amount: reais(10_000), investedAt: addMonths(now, -8), maturity: addMonths(now, 10), rate: '94% CDI' }),
    investment({ institution: 'XP Investimentos', name: 'Tesouro IPCA+ 2035', kind: 'treasury', amount: reais(12_500), investedAt: addMonths(now, -20), maturity: '2035-05-15', rate: 'IPCA + 6,2%' }),
    investment({ institution: 'XP Investimentos', name: 'LCA BTG', kind: 'lca', amount: reais(8_000), investedAt: addMonths(now, -5), maturity: addMonths(now, 19), rate: '96% CDI' }),
    investment({ institution: 'XP Investimentos', name: 'FII HGLG11', kind: 'stock', amount: reais(4_200), investedAt: addMonths(now, -11), maturity: '', rate: 'Dividend yield ~8,5%' }),
    investment({ institution: 'Nubank', name: 'CDB Liquidez diária', kind: 'cdb', amount: reais(5_000), investedAt: addMonths(now, -18), maturity: addMonths(now, -6), rate: '100% CDI', redeemedAt: addMonths(now, -6), redeemedAmount: reais(5_640) }),
  ]

  const card = (institution: string, name: string, lastDigits: string, limit: number, closingDay: number, dueDay: number) =>
    accounts.push({ ...newSyncable(), institution, name, type: 'creditCard', card: { lastDigits, limit: reais(limit), closingDay, dueDay } })
  card('Nubank', 'Nubank', '4321', 12_000, 8, 15)
  card('Itaú', 'Itaú Personnalité', '9876', 20_000, 15, 22)

  return { accounts, balances, investments }
}

function seedBills(): BillsData {
  const month = currentMonth()
  const bills: Bill[] = []
  const payments: BillPayment[] = []

  function bill(fields: Partial<Bill> & Pick<Bill, 'name' | 'category' | 'dueDay' | 'estimate'>): Bill {
    const b: Bill = {
      ...newSyncable(),
      frequency: 'monthly',
      paymentMethod: 'boleto',
      startMonth: shiftMonth(month, -12),
      endMonth: '',
      notes: '',
      ...fields,
    }
    bills.push(b)
    return b
  }

  /** Real amounts for past months (paid), and the current month paid only if its due day has passed. */
  function history(b: Bill, amount: (i: number) => number, months = 6) {
    for (let i = months; i >= 0; i -= 1) {
      const m = shiftMonth(month, -i)
      const dueDate = dayOfMonth(m, b.dueDay)
      if (i === 0 && dueDate >= today()) continue
      payments.push({
        ...newSyncable(),
        billId: b.id,
        month: m,
        amount: reais(amount(i)),
        dueDate,
        paidAt: addDays(dueDate, -1),
        notes: '',
        attachments: [],
      })
    }
  }

  history(bill({ name: 'Aluguel', category: 'rent', dueDay: 5, estimate: reais(2_800), paymentMethod: 'pix' }), () => 2_800)
  history(bill({ name: 'Condomínio', category: 'condo', dueDay: 10, estimate: reais(780) }), (i) => 760 + (i % 3) * 15)
  history(bill({ name: 'Luz (Enel)', category: 'electricity', dueDay: 15, estimate: reais(220), paymentMethod: 'autoDebit' }), (i) => 180 + Math.abs(Math.sin(i)) * 90)
  history(bill({ name: 'Água (Sabesp)', category: 'water', dueDay: 20, estimate: reais(95), paymentMethod: 'autoDebit' }), (i) => 82 + (i % 4) * 6)
  bill({ name: 'Gás', category: 'gas', dueDay: 25, estimate: reais(60) })
  history(bill({ name: 'Internet Vivo Fibra', category: 'internet', dueDay: 12, estimate: reais(120), paymentMethod: 'card' }), () => 119.9)
  bill({ name: 'IPTU', category: 'taxes', dueDay: 10, estimate: reais(1_850), frequency: 'yearly', startMonth: `${month.slice(0, 4)}-02` })
  bill({ name: 'IPVA', category: 'taxes', dueDay: 20, estimate: reais(2_340), frequency: 'yearly', startMonth: `${month.slice(0, 4)}-01` })

  return { bills, payments }
}

function seedTransactions(nubank: Account, itau: Account, checking: Account, subscriptions: Subscription[]): TransactionsData {
  const now = today()
  const transactions: Transaction[] = []
  const statements: Statement[] = []

  function add(account: Account, description: string, category: CategoryId, amount: number, daysAgo: number, count = 1, kind: Transaction['kind'] = 'expense') {
    const date = addDays(now, -daysAgo)
    const input = { kind, description, category, accountId: account.id, amount: reais(amount), date, count, notes: '' }
    const firstStatement = account.card ? firstStatementMonth(account.card, date) : undefined
    const groupId = newSyncable().id
    for (const t of splitPurchase({ ...input, firstStatement }, groupId)) transactions.push({ ...newSyncable(), ...t })
  }

  add(nubank, 'Pão de Açúcar', 'groceries', 487.32, 2)
  add(nubank, 'iFood', 'restaurants', 89.9, 3)
  add(nubank, 'Uber', 'rides', 34.5, 4)
  add(nubank, 'Posto Shell', 'fuel', 260, 6)
  add(nubank, 'Estorno iFood', 'refund', 42.5, 7, 1, 'income')
  add(nubank, 'Mercado Livre — fone Bluetooth', 'shopping', 399, 9, 3)
  add(nubank, 'Petz — ração', 'pet', 215.4, 12)
  add(nubank, 'Carrefour', 'groceries', 612.15, 16)
  add(nubank, 'Restaurante Madero', 'restaurants', 186, 20)
  add(nubank, 'Uber', 'rides', 27.8, 24)
  add(nubank, 'Smart TV 55"', 'home', 3_299, 70, 10)
  add(itau, 'Passagem aérea GOL', 'travel', 1_480, 5, 4)
  add(itau, 'Renner', 'clothing', 329.7, 11)
  add(itau, 'Drogasil', 'health', 142.8, 14)
  add(itau, 'Cinemark', 'leisure', 96, 18)
  add(itau, 'Curso de inglês online', 'education', 1_188, 40, 12)

  // Money in and out of the checking account: salary on the 5th, a few Pix
  for (let i = 3; i >= 0; i -= 1) {
    const date = dayOfMonth(shiftMonth(currentMonth(), -i), 5)
    if (date > now) continue
    transactions.push({ ...newSyncable(), kind: 'income', amount: reais(12_400), date, description: 'Salário', category: 'salary', accountId: checking.id, notes: '' })
  }
  add(checking, 'Pix — diarista', 'services', 220, 8)
  add(checking, 'Feira', 'groceries', 74, 10)
  add(checking, 'Rendimento caixinha', 'investmentIncome', 38.2, 1, 1, 'income')

  // Past statements were paid; older ones were never imported, so only their total is known.
  for (const card of [nubank, itau]) {
    const open = firstStatementMonth(card.card!, now)
    for (let k = 1; k <= 4; k += 1) {
      const month = shiftMonth(open, -k)
      const view = buildStatement(card, month, transactions, [], subscriptions, now)
      if (view.dueDate >= now) continue
      const unitemized = k === 1 ? 0 : reais((card === nubank ? 1_900 : 850) + k * 120)
      statements.push({
        ...newSyncable(),
        cardId: card.id,
        month,
        amount: unitemized ? view.itemized + unitemized : 0,
        paidAt: addDays(view.dueDate, -1),
        notes: '',
        attachments: [],
      })
    }
  }

  return { transactions, statements }
}

function seedSubscriptions(nubank: Account, itau: Account): SubscriptionsData {
  const now = today()
  const sub = (fields: Pick<Subscription, 'name' | 'category' | 'amount' | 'cycle' | 'startDate'> & Partial<Subscription>): Subscription => ({
    ...newSyncable(),
    paymentMethod: nubank.name,
    cardId: nubank.id,
    url: '',
    notes: '',
    cancelledAt: '',
    ...fields,
  })

  return {
    subscriptions: [
      sub({ name: 'Netflix', category: 'streaming', amount: reais(44.9), cycle: 'monthly', startDate: addMonths(now, -30), url: 'https://www.netflix.com/account' }),
      sub({ name: 'Spotify Família', category: 'streaming', amount: reais(34.9), cycle: 'monthly', startDate: addDays(addMonths(now, -20), 5) }),
      sub({ name: 'iCloud+ 200 GB', category: 'software', amount: reais(14.9), cycle: 'monthly', startDate: addDays(addMonths(now, -40), -3) }),
      sub({ name: 'Amazon Prime', category: 'streaming', amount: reais(166.8), cycle: 'yearly', startDate: addDays(addMonths(now, -11), 12), paymentMethod: itau.name, cardId: itau.id }),
      sub({ name: 'Smart Fit', category: 'fitness', amount: reais(129.9), cycle: 'monthly', startDate: addDays(addMonths(now, -9), 8), paymentMethod: 'Débito automático', cardId: undefined }),
      sub({ name: 'Plano de celular Claro', category: 'internet', amount: reais(69.9), cycle: 'monthly', startDate: addDays(addMonths(now, -24), 1) }),
      sub({ name: 'Seguro residencial', category: 'insurance', amount: reais(312), cycle: 'semiannual', startDate: addDays(addMonths(now, -5), 20), paymentMethod: itau.name, cardId: itau.id }),
      sub({ name: 'Disney+', category: 'streaming', amount: reais(33.9), cycle: 'monthly', startDate: addMonths(now, -15), cancelledAt: addMonths(now, -2) }),
    ],
  }
}
