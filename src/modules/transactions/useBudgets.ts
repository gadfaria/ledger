import { useCallback, useMemo } from 'react'
import type { CategoryId } from '@/domain/categories'
import { useCollection } from '@/storage/useCollection'
import { budgetWrites, limitsFor, type BudgetData } from './budget'

const EMPTY: BudgetData = { budgets: [] }

/** Monthly limits per category: the `budgets` collection. Call once per screen. */
export function useBudgets() {
  const { data, loading, save } = useCollection('budgets', EMPTY)
  const budgets = useMemo(() => (data?.budgets ?? []).filter((b) => !b.deleted), [data])

  const limitsOf = useCallback((month: string) => limitsFor(month, budgets), [budgets])

  /** Sets limits from `month` on (0 removes one). */
  const setLimits = useCallback(
    (month: string, limits: Map<CategoryId, number>) => {
      const writes = budgetWrites(month, limits, budgets)
      return writes.length ? save({ budgets: writes }) : Promise.resolve(true)
    },
    [budgets, save],
  )

  return { loading, limitsOf, setLimits }
}

export type BudgetsApi = ReturnType<typeof useBudgets>
