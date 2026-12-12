import { useCallback, useMemo } from 'react'
import { newSyncable, touch } from '@/domain/merge'
import { today } from '@/lib/format'
import { useCollection } from '@/storage/useCollection'
import type { Recurring, RecurringData, RecurringInput } from './types'

const EMPTY: RecurringData = { recurring: [] }

/** Recurring items: the `recurring` collection. Call once per screen and pass it down. */
export function useRecurring() {
  const { data, loading, save } = useCollection('recurring', EMPTY)

  const derived = useMemo(() => {
    const all = (data?.recurring ?? []).filter((r) => !r.deleted).sort((a, b) => a.name.localeCompare(b.name))
    return {
      all,
      active: all.filter((r) => !r.endDate),
      ended: all.filter((r) => r.endDate).sort((a, b) => b.endDate.localeCompare(a.endDate)),
    }
  }, [data])

  const saveRecurring = useCallback(
    (input: RecurringInput, existing?: Recurring) =>
      save({ recurring: [existing ? touch(existing, input) : { ...newSyncable(), ...input, endDate: '' }] }),
    [save],
  )

  /** Stops it after today; what was already paid stays in Lançamentos. */
  const endRecurring = useCallback((item: Recurring) => save({ recurring: [touch(item, { endDate: today() })] }), [save])

  const reactivateRecurring = useCallback((item: Recurring) => save({ recurring: [touch(item, { endDate: '' })] }), [save])

  /** Removes the item; what was paid for it stays in Lançamentos (the screen removes what is still unpaid). */
  const deleteRecurring = useCallback((item: Recurring) => save({ recurring: [touch(item, { deleted: true })] }), [save])

  /** Removes the items that go through an account, when the account itself is removed. */
  const deleteForAccount = useCallback(
    (accountId: string) => {
      const items = derived.all.filter((r) => r.accountId === accountId)
      return items.length ? save({ recurring: items.map((r) => touch(r, { deleted: true })) }) : Promise.resolve(true)
    },
    [save, derived],
  )

  return { loading, ...derived, saveRecurring, endRecurring, reactivateRecurring, deleteRecurring, deleteForAccount }
}

export type RecurringApi = ReturnType<typeof useRecurring>
