import type { CategoryId } from '@/domain/categories'
import { parseMoney, shiftMonth } from '@/lib/format'
import type { Recurring } from '@/modules/recurring/types'
import type { CardDetails } from '@/modules/finance/types'
import type { PurchaseInput, Transaction } from '@/modules/transactions/types'
import { firstStatementMonth } from './statements'

/**
 * Import of a Nubank credit card statement exported as CSV ("Exportar fatura"):
 *
 *   date,title,amount
 *   2026-12-02,Pão de Açúcar,487.32
 *   2026-11-20,Mercado Livre - Parcela 2/3,133.00
 *   2026-12-05,Pagamento recebido,-2300.00
 *
 * Older exports add a `category` column; columns are found by name, in English or Portuguese.
 */

/** purchase: money out; credit: refunds and discounts (money in); payment: the previous statement being paid; recurring: already tracked in Recorrentes */
export type ImportKind = 'purchase' | 'credit' | 'payment' | 'recurring'

export interface ImportRow {
  /** 1-based line in the file, for error messages and keys */
  line: number
  /** YYYY-MM-DD */
  date: string
  /** Title without the "- Parcela 2/10" suffix */
  description: string
  /** This statement's charge in cents (negative for credits and payments) */
  amount: number
  installment?: { number: number; count: number }
  kind: ImportKind
}

export interface ParseResult {
  rows: ImportRow[]
  /** Lines that could not be read, with the reason */
  errors: string[]
}

/** Lowercase without accents. */
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/** Splits one CSV line, honoring double quotes ("a, b" stays one field; "" is a quote). */
function splitCsvLine(line: string, separator: string): string[] {
  const fields: string[] = []
  let current = ''
  let quoted = false
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        current += '"'
        i += 1
      } else if (char === '"') quoted = false
      else current += char
    } else if (char === '"') quoted = true
    else if (char === separator) {
      fields.push(current)
      current = ''
    } else current += char
  }
  fields.push(current)
  return fields.map((f) => f.trim())
}

/** "2026-12-02" or "02/12/2026" → "2026-12-02"; null when unreadable. */
function parseDate(value: string): string | null {
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`
  const br = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (br) return `${br[3]}-${br[2]}-${br[1]}`
  return null
}

const INSTALLMENT = /\s*[-–]?\s*parcela\s+(\d+)\s*\/\s*(\d+)\s*$/i

function findColumn(header: string[], names: string[]): number {
  return header.findIndex((h) => names.includes(normalize(h)))
}

export function parseNubankCsv(text: string): ParseResult {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/)
  const headerIndex = lines.findIndex((l) => l.trim() !== '')
  if (headerIndex < 0) return { rows: [], errors: ['O arquivo está vazio.'] }

  const separator = lines[headerIndex].includes(';') && !lines[headerIndex].includes(',') ? ';' : ','
  const header = splitCsvLine(lines[headerIndex], separator)
  const dateCol = findColumn(header, ['date', 'data'])
  const titleCol = findColumn(header, ['title', 'titulo', 'descricao', 'description'])
  const amountCol = findColumn(header, ['amount', 'valor'])
  if (dateCol < 0 || titleCol < 0 || amountCol < 0) {
    return { rows: [], errors: ['Não parece uma fatura do Nubank: faltam as colunas date, title e amount.'] }
  }

  const rows: ImportRow[] = []
  const errors: string[] = []
  for (let i = headerIndex + 1; i < lines.length; i += 1) {
    if (lines[i].trim() === '') continue
    const fields = splitCsvLine(lines[i], separator)
    const line = i + 1
    const date = parseDate(fields[dateCol] ?? '')
    const amount = parseMoney(fields[amountCol] ?? '')
    const title = fields[titleCol] ?? ''
    if (!date || amount === null || !title) {
      errors.push(`Linha ${line}: não foi possível ler "${lines[i]}".`)
      continue
    }
    const match = title.match(INSTALLMENT)
    const installment = match ? { number: Number(match[1]), count: Number(match[2]) } : undefined
    const description = (match ? title.slice(0, match.index) : title).trim() || title
    const kind: ImportKind = /pagamento recebido/i.test(title) ? 'payment' : amount < 0 ? 'credit' : 'purchase'
    rows.push({ line, date, description, amount, installment: installment && installment.count > 1 ? installment : undefined, kind })
  }
  return { rows, errors }
}

/** "Uber *Uber *Trip" → "uber uber"; the first words, enough to recognize a merchant. */
export function merchantKey(description: string): string {
  return normalize(description)
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((word) => word.length > 1 && !/^\d+$/.test(word))
    .slice(0, 2)
    .join(' ')
}

/** Checked in order: "mercado livre" must win over "mercado", "smart fit" over the rest. */
const RULES: [RegExp, CategoryId][] = [
  [/mercado ?livre|mercadolivre|amazon|aliexpress|shopee|shein|magalu|magazine luiza|americanas|casas bahia/, 'shopping'],
  [/netflix|spotify|disney|hbo ?max|prime ?video|globoplay|deezer|youtube ?premium|paramount|crunchyroll/, 'streaming'],
  [/apple\.com|icloud|google ?one|microsoft|adobe|openai|chatgpt|notion|dropbox/, 'software'],
  [/smart ?fit|bodytech|academia|gympass|wellhub|totalpass/, 'fitness'],
  [/ifood|rappi|restaurante|lanchonete|padaria|burger|mc ?donald|pizza|sushi|starbucks|cafe|outback|madero|subway|ze delivery|habib/, 'restaurants'],
  [/supermerc|mercado|carrefour|pao de acucar|assai|atacad|hortifruti|sams club|st marche|oba /, 'groceries'],
  [/posto|shell|ipiranga|petrobras|combust/, 'fuel'],
  [/estacion|sem parar|conectcar|veloe|auto ?pecas|lava ?jato|detran/, 'car'],
  [/uber|99 ?app|99pop|cabify|metro|bilhete unico|sptrans|onibus|buser/, 'rides'],
  [/petz|cobasi|pet ?shop|petlove|veterin/, 'pet'],
  [/drogasil|droga ?raia|drogaria|farmacia|pague menos|panvel|hospital|clinica|laborat|fleury|dentist|unimed/, 'health'],
  [/udemy|alura|coursera|escola|faculdade|curso|livraria/, 'education'],
  [/latam|gol linhas|voegol|azul linhas|voeazul|airbnb|booking|hotel|decolar|cvc|smiles|123milhas/, 'travel'],
  [/cinema|cinemark|ingresso|steam|playstation|xbox|nintendo|teatro|show/, 'leisure'],
  [/renner|riachuelo|c ?& ?a|zara|hering|centauro|netshoes|nike|adidas/, 'clothing'],
  [/boticario|natura|sephora|salao|barbearia|beleza/, 'beauty'],
  [/leroy|telhanorte|tok ?stok|etna|camicado|ikea|casa ?show/, 'home'],
  [/iof|anuidade|tarifa|juros|encargo/, 'fees'],
]

/**
 * A category for an imported purchase: the one used last time for the same merchant,
 * otherwise a keyword rule, otherwise Outros.
 */
export function suggestCategory(description: string, learned: Map<string, CategoryId>): CategoryId {
  const known = learned.get(merchantKey(description))
  if (known) return known
  const text = normalize(description)
  return RULES.find(([pattern]) => pattern.test(text))?.[1] ?? 'other'
}

/** Merchant → category from spending already registered, newest last so it wins. */
export function learnCategories(transactions: Transaction[]): Map<string, CategoryId> {
  const learned = new Map<string, CategoryId>()
  const sorted = transactions.filter((t) => t.kind === 'expense').sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
  for (const t of sorted) {
    if (t.category !== 'other') learned.set(merchantKey(t.description), t.category)
  }
  return learned
}

/**
 * Marks charges of recurring expenses already tracked on this card (they are counted on its statements),
 * so they aren't counted twice: same first word of the name and an amount within 10%.
 */
export function markRecurring(rows: ImportRow[], recurring: Recurring[], cardId: string): ImportRow[] {
  const charged = recurring.filter((r) => r.accountId === cardId && r.kind === 'expense' && !r.deleted)
  return rows.map((row) => {
    if (row.kind !== 'purchase' || row.installment) return row
    const text = normalize(row.description)
    const match = charged.some((r) => {
      if (row.date < r.startDate || (r.endDate && row.date > r.endDate)) return false
      const word = merchantKey(r.name).split(' ')[0]
      return word.length >= 3 && text.includes(word) && Math.abs(row.amount - r.amount) <= r.amount * 0.1
    })
    return match ? { ...row, kind: 'recurring' } : row
  })
}

/** The statement the file belongs to: from a date in the file name (Nubank_2027-01-15.csv), else the newest one-off purchase. */
export function guessStatementMonth(fileName: string, rows: ImportRow[], card: Pick<CardDetails, 'dueDay' | 'closingDay'>): string | null {
  const fromName = fileName.match(/(\d{4})-(\d{2})-\d{2}/)
  if (fromName) return `${fromName[1]}-${fromName[2]}`
  const latest = rows
    .filter((r) => r.kind === 'purchase' && !r.installment)
    .map((r) => r.date)
    .sort()
    .at(-1)
  return latest ? firstStatementMonth(card, latest) : null
}

/** What a row becomes: installments are rebuilt from "Parcela k/n", so every installment exists and later statements recognize theirs. */
export function toPurchase(row: ImportRow, cardId: string, statementMonth: string, category: CategoryId): PurchaseInput {
  const count = row.installment?.count ?? 1
  const number = row.installment?.number ?? 1
  return {
    kind: row.kind === 'credit' ? 'income' : 'expense',
    description: row.description,
    category,
    accountId: cardId,
    amount: Math.abs(row.amount) * count,
    date: row.date,
    count,
    firstStatement: shiftMonth(statementMonth, -(number - 1)),
    notes: '',
  }
}

/**
 * Rows already registered in this statement, keyed by line. A row matches a transaction of the
 * same kind and amount (to the cent), the same installment, and the same date or merchant.
 * Each transaction matches one row at most, so two equal coffees on the same day stay two.
 */
export function findDuplicates(rows: ImportRow[], existing: Transaction[], cardId: string, statementMonth: string): Set<number> {
  const candidates = existing.filter((t) => t.accountId === cardId && t.statementMonth === statementMonth && !t.deleted)
  const used = new Set<string>()
  const duplicates = new Set<number>()
  for (const row of rows) {
    if (row.kind !== 'purchase' && row.kind !== 'credit') continue
    const kind = row.kind === 'credit' ? 'income' : 'expense'
    const match = candidates.find((t) => {
      if (used.has(t.id) || t.kind !== kind || Math.abs(t.amount - Math.abs(row.amount)) > 1) return false
      if ((t.installment?.count ?? 1) !== (row.installment?.count ?? 1)) return false
      if (row.installment && t.installment?.number !== row.installment.number) return false
      const date = t.installment?.purchaseDate ?? t.date
      return date === row.date || merchantKey(t.description) === merchantKey(row.description)
    })
    if (match) {
      used.add(match.id)
      duplicates.add(row.line)
    }
  }
  return duplicates
}

/** What the statement adds up to: everything except the payment of the previous one. */
export function statementTotal(rows: ImportRow[]): number {
  return rows.filter((r) => r.kind !== 'payment').reduce((sum, r) => sum + r.amount, 0)
}
