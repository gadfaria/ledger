import type { CategoryId } from '@/domain/categories'
import { newSyncable, touch } from '@/domain/merge'
import type { Syncable } from '@/domain/types'
import type { Entry } from './month-entries'

/** A monthly spending limit for a category, from `month` on until a later entry for the same category. */
export interface Budget extends Syncable {
  category: CategoryId
  /** Cents a month; 0 removes the limit from `month` on */
  amount: number
  /** YYYY-MM it starts applying */
  month: string
}

export type BudgetData = {
  budgets: Budget[]
}

/** Each category's limit in a month: its latest entry on or before that month. Categories without one are left out. */
export function limitsFor(month: string, budgets: Budget[]): Map<CategoryId, number> {
  const latest = new Map<CategoryId, Budget>()
  for (const b of budgets) {
    if (b.deleted || b.month > month) continue
    const current = latest.get(b.category)
    if (!current || b.month > current.month || (b.month === current.month && b.updatedAt > current.updatedAt)) latest.set(b.category, b)
  }
  return new Map([...latest].filter(([, b]) => b.amount > 0).map(([category, b]) => [category, b.amount]))
}

/**
 * What to save so `limits` apply from `month` on (0 removes one). Only categories
 * whose limit changes are written, and their later entries go, so the new limit
 * also reaches the months after.
 */
export function budgetWrites(month: string, limits: Map<CategoryId, number>, budgets: Budget[]): Budget[] {
  const current = limitsFor(month, budgets)
  const writes: Budget[] = []
  for (const [category, amount] of limits) {
    if ((current.get(category) ?? 0) === amount) continue
    const own = budgets.filter((b) => !b.deleted && b.category === category)
    const existing = own.find((b) => b.month === month)
    writes.push(existing ? touch(existing, { amount }) : { ...newSyncable(), category, amount, month })
    for (const later of own) if (later.month > month) writes.push(touch(later, { deleted: true }))
  }
  return writes
}

/** What a month's spending is in each category, forecasts included. */
export function spentByCategory(entries: Entry[]): Map<CategoryId, number> {
  const spent = new Map<CategoryId, number>()
  for (const e of entries) if (e.kind === 'expense' && e.category) spent.set(e.category, (spent.get(e.category) ?? 0) + e.amount)
  return spent
}

export interface BudgetLine {
  category: CategoryId
  limit: number
  /** Dated up to today */
  spent: number
  /** Still to come this month: bills, subscriptions and installments dated later */
  scheduled: number
}

/** Budgeted categories with what was spent and what is still scheduled, the most used first. */
export function budgetLines(limits: Map<CategoryId, number>, entries: Entry[], todayIso: string): BudgetLine[] {
  const lines = new Map([...limits].map(([category, limit]) => [category, { category, limit, spent: 0, scheduled: 0 }]))
  for (const e of entries) {
    const line = e.kind === 'expense' && e.category ? lines.get(e.category) : undefined
    if (!line) continue
    if (e.date <= todayIso) line.spent += e.amount
    else line.scheduled += e.amount
  }
  const used = (l: BudgetLine) => (l.spent + l.scheduled) / l.limit
  return [...lines.values()].sort((a, b) => used(b) - used(a) || b.limit - a.limit)
}

export function budgetTotals(lines: BudgetLine[]): { limit: number; spent: number; scheduled: number } {
  return lines.reduce((t, l) => ({ limit: t.limit + l.limit, spent: t.spent + l.spent, scheduled: t.scheduled + l.scheduled }), { limit: 0, spent: 0, scheduled: 0 })
}
