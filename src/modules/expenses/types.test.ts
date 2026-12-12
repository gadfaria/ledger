import { describe, expect, it } from 'vitest'
import { isDueIn } from './types'

describe('isDueIn', () => {
  it('is due every month from the start until the end', () => {
    const bill = { frequency: undefined, startMonth: '2026-03', endMonth: '2026-05' }
    expect(['2026-02', '2026-03', '2026-05', '2026-06'].map((month) => isDueIn(bill, month))).toEqual([false, true, true, false])
  })

  it('repeats every cycle from the first month', () => {
    const bill = { frequency: 'quarterly' as const, startMonth: '2026-11', endMonth: '' }
    expect(['2026-11', '2026-12', '2027-02', '2027-05'].map((month) => isDueIn(bill, month))).toEqual([true, false, true, true])
  })
})
