import { useCallback, useEffect, useState } from 'react'
import type { CollectionData } from '@/domain/types'
import { useStore } from './context'

/**
 * Loads one collection file and exposes a `save` that merges changes into it.
 * `empty` must be a stable (module-level) object: it is the collection's shape and defaults.
 */
export function useCollection<T extends CollectionData>(key: string, empty: T) {
  const { store, reportError } = useStore()
  const [data, setData] = useState<T | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    store
      .open()
      .then(() => store.load(key, empty))
      .then(
        (loaded) => !cancelled && setData(loaded),
        (err) => {
          if (cancelled) return
          setFailed(true)
          reportError(err)
        },
      )
    return () => {
      cancelled = true
    }
  }, [store, key, empty, reportError])

  const save = useCallback(
    async (changes: Partial<T>): Promise<boolean> => {
      try {
        setData(await store.save(key, empty, changes))
        return true
      } catch (err) {
        reportError(err)
        return false
      }
    },
    [store, key, empty, reportError],
  )

  return { data, loading: !data && !failed, failed, save }
}
