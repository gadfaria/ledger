import type { CategoryId } from '@/domain/categories'
import { csvSeparator, findColumn, normalize, parseCsvDate, splitCsvLine } from '@/lib/csv'
import { parseDate, parseMoney, shiftMonth } from '@/lib/format'
import { merchantKey, suggestCategory } from '@/modules/cards/nubank-import'
import { statementPaidOn } from '@/modules/cards/statements'
import { guessAccount, isCard, isClosed, type Account } from '@/modules/finance/types'
import { linkKey, occurrenceIn, settledBy, type Recurring } from '@/modules/recurring/types'
import type { FlowKind, Transaction, TransactionInput, TransactionKind } from './types'

/**
 * Import of a bank account statement: the CSV of a Nubank account ("Data,Valor,Identificador,Descrição"),
 * a similar CSV from another bank, or an OFX file, which most Brazilian banks export.
 */

export interface BankRow {
  /** 1-based: the line of a CSV, the entry of an OFX file */
  line: number
  /** YYYY-MM-DD */
  date: string
  /** As the bank wrote it */
  memo: string
  /** Who was paid, or who paid: the memo without the bank's prefixes and account details */
  description: string
  /** Signed cents: negative went out */
  amount: number
  /** The bank's id for the line, when the file has one */
  externalId?: string
}

export interface BankFile {
  rows: BankRow[]
  /** Lines that could not be read, with the reason */
  errors: string[]
  /** The balance the file closes with, when it says (OFX) */
  balance?: { amount: number; date: string }
}

export function parseBankFile(text: string): BankFile {
  return /<OFX>|OFXHEADER/i.test(text) ? parseOfx(text) : parseBankCsv(text)
}

const DATE_COLUMNS = ['data', 'date', 'data lancamento', 'data do lancamento', 'data movimento']
const AMOUNT_COLUMNS = ['valor', 'amount', 'valor (r$)']
const MEMO_COLUMNS = ['descricao', 'description', 'historico', 'lancamento', 'title', 'titulo']
const ID_COLUMNS = ['identificador', 'id']

export function parseBankCsv(text: string): BankFile {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/)
  // Some banks put the account and the period above the header
  const headerIndex = lines.slice(0, 20).findIndex((line) => {
    const header = splitCsvLine(line, csvSeparator(line))
    return findColumn(header, DATE_COLUMNS) >= 0 && findColumn(header, AMOUNT_COLUMNS) >= 0
  })
  if (headerIndex < 0) return { rows: [], errors: ['Não parece um extrato: faltam as colunas de data e valor.'] }

  const separator = csvSeparator(lines[headerIndex])
  const header = splitCsvLine(lines[headerIndex], separator)
  const dateCol = findColumn(header, DATE_COLUMNS)
  const amountCol = findColumn(header, AMOUNT_COLUMNS)
  const memoCol = findColumn(header, MEMO_COLUMNS)
  const idCol = findColumn(header, ID_COLUMNS)

  const rows: BankRow[] = []
  const errors: string[] = []
  for (let i = headerIndex + 1; i < lines.length; i += 1) {
    if (lines[i].trim() === '') continue
    const fields = splitCsvLine(lines[i], separator)
    const line = i + 1
    const date = parseCsvDate(fields[dateCol] ?? '')
    const amount = parseMoney(fields[amountCol] ?? '')
    const memo = fields[memoCol] ?? ''
    if (!date || amount === null || !memo) {
      errors.push(`Linha ${line}: não foi possível ler "${lines[i]}".`)
      continue
    }
    if (amount === 0) continue
    rows.push({ line, date, memo, description: cleanDescription(memo), amount, externalId: fields[idCol] || undefined })
  }
  return { rows, errors }
}

const decodeEntities = (value: string) =>
  value.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&(apos|#39);/g, "'")

/** A tag's value; OFX 1.x is SGML, where tags may never close. */
function ofxField(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i'))
  return match ? decodeEntities(match[1].trim()) : ''
}

/** "20261205120000[-3:BRT]" → "2026-12-05" */
function ofxDate(value: string): string | null {
  const match = value.match(/^(\d{4})(\d{2})(\d{2})/)
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null
}

export function parseOfx(text: string): BankFile {
  const blocks = text
    .split(/<STMTTRN>/i)
    .slice(1)
    .map((block) => block.split(/<\/STMTTRN>/i)[0])
  const rows: BankRow[] = []
  const errors: string[] = []
  blocks.forEach((block, i) => {
    const line = i + 1
    const date = ofxDate(ofxField(block, 'DTPOSTED'))
    const amount = parseMoney(ofxField(block, 'TRNAMT'))
    const name = ofxField(block, 'NAME')
    const memoField = ofxField(block, 'MEMO')
    // Banks fill one, the other or both; both only when one doesn't repeat the other
    const both = name && memoField && !normalize(memoField).includes(normalize(name)) && !normalize(name).includes(normalize(memoField))
    const memo = both ? `${name} - ${memoField}` : memoField.length >= name.length ? memoField : name
    if (!date || amount === null || !memo) {
      errors.push(`Lançamento ${line}: não foi possível ler.`)
      return
    }
    if (amount === 0) return
    rows.push({ line, date, memo, description: cleanDescription(memo), amount, externalId: ofxField(block, 'FITID') || undefined })
  })

  const ledger = text.match(/<LEDGERBAL>([\s\S]*?)(<\/LEDGERBAL>|$)/i)?.[1] ?? ''
  const balanceAmount = parseMoney(ofxField(ledger, 'BALAMT'))
  const balanceDate = ofxDate(ofxField(ledger, 'DTASOF'))
  const balance = balanceAmount !== null && balanceDate ? { amount: balanceAmount, date: balanceDate } : undefined
  return { rows, errors, balance }
}

/** What banks put before who was paid: "Transferência enviada pelo Pix - ", "Compra no débito - "… */
const PREFIXES = [
  /^transfer[eê]ncia (enviada|recebida)( pelo pix)?\s*-\s*/i,
  /^compra no d[eé]bito( via nupay)?\s*-\s*/i,
  /^pagamento de boleto efetuado\s*-\s*/i,
  /^pix (enviado|recebido|transf\w*)\s*(-\s*)?/i,
  /^(compra cart[aã]o deb\w*|compra d[eé]bito|pag(amento)? boleto|d[eé]b(ito)? autom\w*|sispag)\s*(-\s*)?/i,
]

/**
 * "Transferência enviada pelo Pix - FULANO - •••.123.456-•• - BANCO (0001) Agência: 1 Conta: 2" → "FULANO":
 * the bank's prefix goes, and so do the parts after the name that only identify the account.
 */
export function cleanDescription(memo: string): string {
  const rest = PREFIXES.reduce((text, prefix) => text.replace(prefix, ''), memo.trim())
  const [first, ...others] = rest.split(/\s+-\s+/)
  const kept = [first]
  for (const part of others) {
    if (/^[•*\d]|ag[eê]ncia|conta:/i.test(part)) break
    kept.push(part)
  }
  return kept.join(' - ').trim() || memo.trim()
}

const CARD_PAYMENT = /pagamento (de )?fatura|pgto fatura|pag fatura|fatura (do )?cart/
const INVESTMENT = /aplicacao|resgate|\brdb\b|\bcdb\b|caixinha|poupanca|tesouro direto/
const OWN_TRANSFER = /mesma titularidade|entre contas/
const INCOME_RULES: [RegExp, CategoryId][] = [
  [/salario|folha|proventos|pagto sal/, 'salary'],
  [/rendimento|juros|dividendo/, 'investmentIncome'],
  [/estorno|reembolso|devolucao|cashback/, 'refund'],
]

/** What a row should become, before the person reviews it. */
export interface BankSuggestion {
  kind: TransactionKind
  /** Spending or income category; unused on transfers */
  category: CategoryId
  /** Transfers: the person's other account, '' for one not tracked here */
  otherAccountId: string
  /** Transfers to a card: the statement it pays */
  paysStatement?: string
  /** The recurring occurrence it settles; `pending` is what was entered ahead for it, which it completes */
  recurring?: { item: Recurring; date: string; pending?: Transaction }
  /** Already registered */
  duplicate: boolean
  /** Why it was read this way, for the review */
  note?: string
}

export interface BankContext {
  /** The account the statement is from */
  account: Account
  /** Every account, cards included */
  accounts: Account[]
  transactions: Transaction[]
  recurring: Recurring[]
  isStatementPaid: (cardId: string, month: string) => boolean
}

const dayDiff = (a: string, b: string) => Math.round((parseDate(a).getTime() - parseDate(b).getTime()) / 86_400_000)

/** Which way a transaction moved money for an account. */
function direction(t: Transaction, accountId: string): 'in' | 'out' {
  if (t.kind === 'transfer') return t.accountId === accountId ? 'out' : 'in'
  return t.kind === 'expense' ? 'out' : 'in'
}

/**
 * Rows already registered on the account, by line: the same bank id, or else the same amount, the same
 * direction and a date at most 3 days apart. Two lines that both have a bank id are told apart by it, so
 * the looser match only pairs a row with a transaction typed by hand (or the other way round). Each
 * transaction matches one row at most.
 */
export function findBankDuplicates(rows: BankRow[], existing: Transaction[], accountId: string): Set<number> {
  const touching = existing.filter(
    (t) => !t.deleted && !t.pending && (t.accountId === accountId || (t.kind === 'transfer' && t.toAccountId === accountId)),
  )
  const byId = new Map(touching.filter((t) => t.externalId).map((t) => [t.externalId, t]))
  const used = new Set<string>()
  const duplicates = new Set<number>()
  // Bank ids first, so a looser match doesn't take a transaction another row is sure of
  for (const row of rows) {
    const match = row.externalId ? byId.get(row.externalId) : undefined
    if (match && !used.has(match.id)) {
      used.add(match.id)
      duplicates.add(row.line)
    }
  }
  for (const row of rows) {
    if (duplicates.has(row.line)) continue
    const way = row.amount < 0 ? 'out' : 'in'
    const [match] = touching
      .filter(
        (t) =>
          !used.has(t.id) &&
          !(row.externalId && t.externalId) &&
          Math.abs(t.amount - Math.abs(row.amount)) <= 1 &&
          direction(t, accountId) === way &&
          Math.abs(dayDiff(t.date, row.date)) <= 3,
      )
      .sort((a, b) => Math.abs(dayDiff(a.date, row.date)) - Math.abs(dayDiff(b.date, row.date)))
    if (match) {
      used.add(match.id)
      duplicates.add(row.line)
    }
  }
  return duplicates
}

/**
 * The occurrence of a recurring item on this account that a row pays (or receives): a word of its name as a word of the memo
 * and an amount close to the expected one (10%, or 40% when it varies) within 10 days, or the exact
 * amount within 5 days. The closest date wins; occurrences already settled or `claimed` are skipped.
 */
function matchRecurring(row: BankRow, kind: FlowKind, ctx: BankContext, settled: Map<string, Transaction>, claimed: Set<string>) {
  // Whole words, so "LUZIA" doesn't pay "Luz"
  const words = new Set(normalize(row.memo).split(/[^a-z0-9]+/))
  const amount = Math.abs(row.amount)
  const month = row.date.slice(0, 7)
  let best: { item: Recurring; date: string; pending?: Transaction; days: number } | undefined
  for (const item of ctx.recurring) {
    if (item.deleted || item.kind !== kind || item.accountId !== ctx.account.id) continue
    // "Luz (Enel)" is found by "luz" or by "enel"
    const named = merchantKey(item.name)
      .split(' ')
      .some((word) => word.length >= 3 && words.has(word))
    for (const m of [shiftMonth(month, -1), month, shiftMonth(month, 1)]) {
      const date = occurrenceIn(item, m)
      const key = date && linkKey(item.id, date)
      if (!date || !key || claimed.has(key)) continue
      const entered = settled.get(key)
      if (entered && !entered.pending) continue
      const expected = entered?.amount ?? item.amount
      const days = Math.abs(dayDiff(date, row.date))
      const off = Math.abs(amount - expected)
      const match = (named && days <= 10 && off <= expected * (item.variable ? 0.4 : 0.1)) || (days <= 5 && off <= Math.max(1, expected * 0.01))
      if (match && (!best || days < best.days)) best = { item, date, pending: entered, days }
    }
  }
  return best && { item: best.item, date: best.date, pending: best.pending }
}

function incomeCategory(row: BankRow, learned: Map<string, CategoryId>): CategoryId {
  const known = learned.get(merchantKey(row.description))
  if (known) return known
  const text = normalize(row.memo)
  return INCOME_RULES.find(([pattern]) => pattern.test(text))?.[1] ?? 'otherIncome'
}

/**
 * A suggestion for every row, by line. Card bill payments become transfers to the card, paying the
 * statement closed by then; investments moving in and out, transfers to the person's investment account;
 * the rest spending or income, matched to recurring items or given a category learned from earlier ones.
 */
export function suggestRows(
  rows: BankRow[],
  ctx: BankContext,
  learned: { expense: Map<string, CategoryId>; income: Map<string, CategoryId> },
): Map<number, BankSuggestion> {
  const others = ctx.accounts.filter((a) => !isClosed(a) && a.id !== ctx.account.id)
  const cards = others.filter((a) => isCard(a) && a.card)
  const card = cards.find((c) => normalize(c.institution) === normalize(ctx.account.institution)) ?? cards[0]
  const investment = guessAccount(ctx.account.institution, others)
  const investmentId = investment && investment.type !== 'checking' ? investment.id : ''
  const duplicates = findBankDuplicates(rows, ctx.transactions, ctx.account.id)
  const settled = settledBy(ctx.transactions)
  const paid = new Set<string>()
  const claimed = new Set<string>()

  const suggestions = new Map<number, BankSuggestion>()
  // Oldest first, so the first of two payments takes the older statement
  for (const row of [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.line - b.line)) {
    const text = normalize(row.memo)
    const out = row.amount < 0
    const duplicate = duplicates.has(row.line)
    if (out && CARD_PAYMENT.test(text)) {
      const paysStatement = card ? statementPaidOn(card.card!, row.date, (m) => paid.has(m) || ctx.isStatementPaid(card.id, m)) : undefined
      if (paysStatement && !duplicate) paid.add(paysStatement)
      suggestions.set(row.line, { kind: 'transfer', category: 'other', otherAccountId: card?.id ?? '', paysStatement, duplicate, note: 'Pagamento de fatura' })
      continue
    }
    if (INVESTMENT.test(text) || OWN_TRANSFER.test(text)) {
      const invested = INVESTMENT.test(text)
      const note = invested ? (out ? 'Aplicação' : 'Resgate') : 'Entre contas suas'
      suggestions.set(row.line, { kind: 'transfer', category: 'other', otherAccountId: invested ? investmentId : '', duplicate, note })
      continue
    }
    const kind: FlowKind = out ? 'expense' : 'income'
    const recurring = duplicate ? undefined : matchRecurring(row, kind, ctx, settled, claimed)
    if (recurring) claimed.add(linkKey(recurring.item.id, recurring.date))
    const category = recurring?.item.category ?? (out ? suggestCategory(row.description, learned.expense) : incomeCategory(row, learned.income))
    suggestions.set(row.line, { kind, category, otherAccountId: '', recurring, duplicate, note: recurring && `Recorrente: ${recurring.item.name}` })
  }
  return suggestions
}

/** What the person settled on for a row. */
export type BankChoice = Pick<BankSuggestion, 'kind' | 'category' | 'otherAccountId' | 'paysStatement' | 'recurring'>

/**
 * What a row becomes: a new transaction, or, when it pays a recurring occurrence entered ahead of time,
 * the changes that complete that pending transaction (keeping its files and description).
 */
export type BankWrite = { input: TransactionInput } | { pending: Transaction; changes: Partial<TransactionInput> }

export function bankWrite(row: BankRow, choice: BankChoice, accountId: string): BankWrite {
  const amount = Math.abs(row.amount)
  if (choice.kind === 'transfer') {
    const out = row.amount < 0
    return {
      input: {
        kind: 'transfer',
        amount,
        date: row.date,
        description: row.description,
        category: 'other',
        accountId: out ? accountId : choice.otherAccountId,
        toAccountId: out ? choice.otherAccountId : accountId,
        paysStatement: out && choice.otherAccountId ? choice.paysStatement : undefined,
        externalId: row.externalId,
        notes: '',
      },
    }
  }
  const link = choice.recurring
  if (link?.pending) {
    return {
      pending: link.pending,
      changes: { amount, date: row.date, category: choice.category, accountId, pending: undefined, externalId: row.externalId },
    }
  }
  return {
    input: {
      kind: choice.kind,
      amount,
      date: row.date,
      description: link ? link.item.name : row.description,
      category: choice.category,
      accountId,
      recurring: link ? { id: link.item.id, date: link.date } : undefined,
      externalId: row.externalId,
      notes: '',
    },
  }
}
