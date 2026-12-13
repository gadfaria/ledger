import { newSyncable } from '@/domain/merge'
import { SCHEMA_VERSION } from '@/domain/types'
import type { CategoryId } from '@/domain/categories'
import { addDays, addMonths, currentMonth, dayOfMonth, shiftMonth, today } from '@/lib/format'
import { buildStatement, firstStatementMonth, splitPurchase } from '@/modules/cards/statements'
import type { Account, BalanceEntry, FinanceData, Investment } from '@/modules/finance/types'
import { occurrencesUpTo, type Recurring, type RecurringData } from '@/modules/recurring/types'
import type { BudgetData } from '@/modules/transactions/budget'
import type { Statement, Transaction, TransactionsData } from '@/modules/transactions/types'

/** Example data for demo mode, dated relative to today so the current month always has something. */
export function seedCollections(): Record<string, object> {
  const finance = seedFinance()
  const account = (name: string) => finance.accounts.find((a) => a.name === name)!
  const checking = finance.accounts.find((a) => a.institution === 'Nubank' && a.type === 'checking')!
  const itauChecking = finance.accounts.find((a) => a.institution === 'Itaú' && a.type === 'checking')!
  const recurring = seedRecurring(account('Nubank'), account('Itaú Personnalité'), checking)
  return {
    finance: { schemaVersion: SCHEMA_VERSION, ...finance },
    recurring: { schemaVersion: SCHEMA_VERSION, ...recurring },
    budgets: { schemaVersion: SCHEMA_VERSION, ...seedBudgets() },
    transactions: {
      schemaVersion: SCHEMA_VERSION,
      ...seedTransactions(account('Nubank'), account('Itaú Personnalité'), checking, itauChecking, account('Caixinha viagem'), recurring.recurring),
    },
  }
}

const reais = (value: number) => Math.round(value * 100)

function seedFinance(): FinanceData {
  const accounts: Account[] = []
  const balances: BalanceEntry[] = []
  const now = today()

  // Balance on the last day of each of the past 12 months, growing with some noise; a closed one stops early.
  function account(institution: string, name: string, type: Account['type'], start: number, growth: number, noise: number, closedMonthsAgo = 0) {
    const a: Account = { ...newSyncable(), institution, name, type }
    accounts.push(a)
    for (let i = 12; i >= closedMonthsAgo; i -= 1) {
      const month = shiftMonth(currentMonth(), -i)
      const date = i === 0 ? addDays(now, -2) : dayOfMonth(month, 31)
      const wobble = Math.sin(i * 1.7 + start) * noise
      balances.push({ ...newSyncable(), accountId: a.id, date, amount: reais(start + growth * (12 - i) + wobble) })
    }
    if (closedMonthsAgo) a.closedAt = dayOfMonth(shiftMonth(currentMonth(), 1 - closedMonthsAgo), 5)
    return a
  }

  const nubank = account('Nubank', '', 'checking', 6_200, 150, 1_800)
  account('Nubank', 'Caixinha viagem', 'savings', 3_000, 400, 0)
  account('Itaú', '', 'checking', 2_400, -20, 900)
  const xp = account('XP Investimentos', '', 'investment', 48_000, 1_350, 600)
  account('Banco Inter', 'Reserva de emergência', 'savings', 18_000, 220, 0)
  account('Binance', '', 'crypto', 4_500, 180, 1_200)
  account('Brasilprev', 'PGBL', 'pension', 22_000, 500, 150)
  // Moved to Nubank and closed
  account('Banco Original', '', 'checking', 3_800, -250, 300, 4)

  const investment = (
    at: Account,
    fields: Pick<Investment, 'name' | 'kind' | 'amount' | 'investedAt' | 'maturity' | 'rate'> & Partial<Pick<Investment, 'redeemedAt' | 'redeemedAmount' | 'notes'>>,
  ): Investment => ({ ...newSyncable(), accountId: at.id, institution: at.institution, redeemedAt: '', redeemedAmount: 0, notes: '', ...fields })

  const investments: Investment[] = [
    investment(xp, { name: 'CDB Banco Master', kind: 'cdb', amount: reais(15_000), investedAt: addMonths(now, -14), maturity: addDays(now, 18), rate: '120% CDI' }),
    investment(xp, { name: 'LCI Banco Inter', kind: 'lci', amount: reais(10_000), investedAt: addMonths(now, -8), maturity: addMonths(now, 10), rate: '94% CDI' }),
    investment(xp, { name: 'Tesouro IPCA+ 2035', kind: 'treasury', amount: reais(12_500), investedAt: addMonths(now, -20), maturity: '2035-05-15', rate: 'IPCA + 6,2%' }),
    investment(xp, { name: 'LCA BTG', kind: 'lca', amount: reais(8_000), investedAt: addMonths(now, -5), maturity: addMonths(now, 19), rate: '96% CDI' }),
    investment(xp, { name: 'FII HGLG11', kind: 'stock', amount: reais(4_200), investedAt: addMonths(now, -11), maturity: '', rate: 'Dividend yield ~8,5%' }),
    investment(nubank, { name: 'CDB Liquidez diária', kind: 'cdb', amount: reais(5_000), investedAt: addMonths(now, -18), maturity: addMonths(now, -6), rate: '100% CDI', redeemedAt: addMonths(now, -6), redeemedAmount: reais(5_640) }),
  ]

  const card = (institution: string, name: string, lastDigits: string, limit: number, closingDay: number, dueDay: number) =>
    accounts.push({ ...newSyncable(), institution, name, type: 'creditCard', card: { lastDigits, limit: reais(limit), closingDay, dueDay } })
  card('Nubank', 'Nubank', '4321', 12_000, 8, 15)
  card('Itaú', 'Itaú Personnalité', '9876', 20_000, 15, 22)

  return { accounts, balances, investments }
}

function seedTransactions(
  nubank: Account,
  itau: Account,
  checking: Account,
  itauChecking: Account,
  savings: Account,
  recurring: Recurring[],
): TransactionsData {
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

  // Recurring items on the checking account: bills paid a day early, the salary on its day
  const varying: Record<string, (i: number) => number> = {
    Condomínio: (i) => 760 + (i % 3) * 15,
    'Luz (Enel)': (i) => 180 + Math.abs(Math.sin(i)) * 90,
    'Água (Sabesp)': (i) => 82 + (i % 4) * 6,
    Gás: (i) => 52 + (i % 2) * 9,
  }
  for (const item of recurring) {
    if (item.accountId !== checking.id) continue
    const dates = occurrencesUpTo(item, currentMonth(), 7)
    dates.forEach((date, i) => {
      const income = item.kind === 'income'
      if (income ? date > now : date >= now) return
      const amount = varying[item.name] ? reais(varying[item.name](dates.length - 1 - i)) : item.amount
      transactions.push({
        ...newSyncable(),
        kind: item.kind,
        amount,
        date: income ? date : addDays(date, -1),
        description: item.name,
        category: item.category,
        accountId: checking.id,
        recurring: { id: item.id, date },
        notes: '',
      })
    })
  }
  add(checking, 'Pix — diarista', 'services', 220, 8)
  add(checking, 'Feira', 'groceries', 74, 10)
  add(checking, 'Rendimento caixinha', 'investmentIncome', 38.2, 1, 1, 'income')

  function transfer(from: Account, to: Account, description: string, amount: number, date: string, paysStatement?: string) {
    transactions.push({ ...newSyncable(), kind: 'transfer', amount, date, description, category: 'other', accountId: from.id, toAccountId: to.id, paysStatement, notes: '' })
  }
  transfer(checking, savings, 'Aplicação caixinha', reais(400), addDays(now, -6))

  // Past statements were paid from the checking account of the same bank; older ones were never
  // imported, so only their total is known.
  for (const [card, payer] of [
    [nubank, checking],
    [itau, itauChecking],
  ]) {
    const open = firstStatementMonth(card.card!, now)
    for (let k = 1; k <= 4; k += 1) {
      const month = shiftMonth(open, -k)
      const view = buildStatement(card, month, transactions, [], recurring, now)
      if (view.dueDate >= now) continue
      const unitemized = k === 1 ? 0 : reais((card === nubank ? 1_900 : 850) + k * 120)
      if (unitemized) {
        statements.push({ ...newSyncable(), cardId: card.id, month, amount: view.itemized + unitemized, paidAt: '', notes: '', attachments: [] })
      }
      transfer(payer, card, `Fatura ${card.name}`, view.itemized + unitemized, addDays(view.dueDate, -1), month)
    }
  }

  return { transactions, statements }
}

/** Limits for the everyday categories, set a few months back. */
function seedBudgets(): BudgetData {
  const month = shiftMonth(currentMonth(), -3)
  const limits: [CategoryId, number][] = [
    ['groceries', 1_400],
    ['restaurants', 250],
    ['rides', 150],
    ['fuel', 400],
    ['shopping', 600],
    ['clothing', 400],
    ['leisure', 300],
    ['health', 250],
    ['pet', 250],
  ]
  return { budgets: limits.map(([category, amount]) => ({ ...newSyncable(), category, amount: reais(amount), month })) }
}

function seedRecurring(nubank: Account, itau: Account, checking: Account): RecurringData {
  const now = today()
  const year = now.slice(0, 4)
  // Bills on the checking account start six months back, so every past one has been paid
  const since = (day: number) => dayOfMonth(shiftMonth(currentMonth(), -6), day)
  const item = (fields: Pick<Recurring, 'name' | 'category' | 'amount' | 'startDate'> & Partial<Recurring>): Recurring => ({
    ...newSyncable(),
    kind: 'expense',
    variable: false,
    frequency: 'monthly',
    endDate: '',
    accountId: checking.id,
    url: '',
    notes: '',
    ...fields,
  })

  return {
    recurring: [
      item({ name: 'Salário', kind: 'income', category: 'salary', amount: reais(12_400), startDate: since(5) }),
      item({ name: 'Aluguel', category: 'rent', amount: reais(2_800), startDate: since(5), notes: 'Pix para a imobiliária' }),
      item({ name: 'Condomínio', category: 'condo', amount: reais(780), variable: true, startDate: since(10) }),
      item({ name: 'Luz (Enel)', category: 'electricity', amount: reais(220), variable: true, startDate: since(15) }),
      item({ name: 'Água (Sabesp)', category: 'water', amount: reais(95), variable: true, startDate: since(20) }),
      item({ name: 'Gás', category: 'gas', amount: reais(60), variable: true, startDate: since(25) }),
      item({ name: 'Smart Fit', category: 'fitness', amount: reais(129.9), startDate: since(18), url: 'https://www.smartfit.com.br' }),
      item({ name: 'IPTU', category: 'taxes', amount: reais(1_850), frequency: 'yearly', startDate: `${year}-02-10` }),
      item({ name: 'IPVA', category: 'taxes', amount: reais(2_340), frequency: 'yearly', startDate: `${year}-01-20` }),
      item({ name: 'Internet Vivo Fibra', category: 'internet', amount: reais(119.9), startDate: since(12), accountId: nubank.id }),
      item({ name: 'Netflix', category: 'streaming', amount: reais(44.9), startDate: addMonths(now, -30), accountId: nubank.id, url: 'https://www.netflix.com/account' }),
      item({ name: 'Spotify Família', category: 'streaming', amount: reais(34.9), startDate: addDays(addMonths(now, -20), 5), accountId: nubank.id }),
      item({ name: 'iCloud+ 200 GB', category: 'software', amount: reais(14.9), startDate: addDays(addMonths(now, -40), -3), accountId: nubank.id }),
      item({ name: 'Plano de celular Claro', category: 'internet', amount: reais(69.9), startDate: addDays(addMonths(now, -24), 1), accountId: nubank.id }),
      item({ name: 'Amazon Prime', category: 'streaming', amount: reais(166.8), frequency: 'yearly', startDate: addDays(addMonths(now, -11), 12), accountId: itau.id }),
      item({ name: 'Seguro residencial', category: 'insurance', amount: reais(312), frequency: 'semiannual', startDate: addDays(addMonths(now, -5), 20), accountId: itau.id }),
      item({ name: 'Disney+', category: 'streaming', amount: reais(33.9), startDate: addMonths(now, -15), endDate: addMonths(now, -2), accountId: nubank.id }),
    ],
  }
}
