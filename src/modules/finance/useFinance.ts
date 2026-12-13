import { useCallback, useMemo } from 'react'
import { newSyncable, touch } from '@/domain/merge'
import { useCollection } from '@/storage/useCollection'
import { today } from '@/lib/format'
import type { Syncable } from '@/domain/types'
import { buildSeries, byNewest } from './net-worth'
import { isCard, isClosed, type Account, type AccountType, type BalanceEntry, type CardDetails, type FinanceData, type Investment } from './types'

const EMPTY: FinanceData = { accounts: [], balances: [], investments: [] }

export type InvestmentInput = Omit<Investment, keyof Syncable | 'redeemedAt' | 'redeemedAmount'>
export type CardInput = { institution: string; name: string; card: CardDetails }

export interface AccountSummary {
  account: Account
  latest: BalanceEntry | undefined
}

export interface InstitutionGroup {
  institution: string
  total: number
  accounts: AccountSummary[]
}

/** Active investments by maturity (no-maturity ones last), redeemed ones newest first. */
function splitInvestments(all: Investment[]) {
  const live = all.filter((i) => !i.deleted)
  return {
    activeInvestments: live
      .filter((i) => !i.redeemedAt)
      .sort((a, b) => (a.maturity || '9999').localeCompare(b.maturity || '9999') || a.name.localeCompare(b.name)),
    redeemedInvestments: live.filter((i) => i.redeemedAt).sort((a, b) => b.redeemedAt.localeCompare(a.redeemedAt)),
  }
}

export function useFinance() {
  const { data, loading, save } = useCollection('finance', EMPTY)

  const derived = useMemo(() => {
    const live = (data?.accounts ?? []).filter((a) => !a.deleted)
    // Cards have no balances: net worth and the accounts table leave them out
    const accounts = live.filter((a) => !isCard(a))
    // Closed accounts keep their history but count as zero now
    const open = accounts.filter((a) => !isClosed(a))
    const cards = live
      .filter(isCard)
      .sort((a, b) => (a.card?.dueDay ?? 0) - (b.card?.dueDay ?? 0) || a.name.localeCompare(b.name))
    const history = new Map<string, BalanceEntry[]>()
    for (const entry of data?.balances ?? []) {
      if (entry.deleted) continue
      const list = history.get(entry.accountId) ?? []
      list.push(entry)
      history.set(entry.accountId, list)
    }
    for (const list of history.values()) list.sort(byNewest)

    const groups = new Map<string, InstitutionGroup>()
    for (const account of open) {
      const latest = history.get(account.id)?.[0]
      const key = account.institution.trim()
      const group = groups.get(key.toLowerCase()) ?? { institution: key, total: 0, accounts: [] }
      group.total += latest?.amount ?? 0
      group.accounts.push({ account, latest })
      groups.set(key.toLowerCase(), group)
    }
    const sortedGroups = [...groups.values()].sort((a, b) => b.total - a.total)
    for (const group of sortedGroups) {
      group.accounts.sort((a, b) => (b.latest?.amount ?? 0) - (a.latest?.amount ?? 0))
    }

    const latestEntries = open.map((a) => history.get(a.id)?.[0]).filter((e) => e !== undefined)
    const closedAccounts: AccountSummary[] = accounts
      .filter(isClosed)
      .sort((a, b) => b.closedAt!.localeCompare(a.closedAt!))
      .map((account) => ({ account, latest: history.get(account.id)?.[0] }))
    return {
      /** Every account but cards, closed ones included */
      accounts,
      cards,
      groups: sortedGroups,
      closedAccounts,
      total: latestEntries.reduce((sum, e) => sum + e.amount, 0),
      lastUpdate: latestEntries.map((e) => e.date).sort().at(-1),
      institutions: sortedGroups.map((g) => g.institution),
      history,
      series: buildSeries(accounts, history, today()),
      ...splitInvestments(data?.investments ?? []),
    }
  }, [data])

  const addAccount = useCallback(
    (input: { institution: string; name: string; type: AccountType }, amount: number, date: string) => {
      const account: Account = { ...newSyncable(), ...input }
      const entry: BalanceEntry = { ...newSyncable(), accountId: account.id, amount, date }
      return save({ accounts: [account], balances: [entry] })
    },
    [save],
  )

  const updateAccount = useCallback(
    (account: Account, changes: Partial<Pick<Account, 'institution' | 'name' | 'type'>>) =>
      save({ accounts: [touch(account, changes)] }),
    [save],
  )

  const addBalance = useCallback(
    (accountId: string, amount: number, date: string) =>
      save({ balances: [{ ...newSyncable(), accountId, amount, date }] }),
    [save],
  )

  const deleteBalance = useCallback(
    (entry: BalanceEntry) => save({ balances: [touch(entry, { deleted: true })] }),
    [save],
  )

  /** Counts as zero from `date` on; balances and investments stay. */
  const closeAccount = useCallback((account: Account, date: string) => save({ accounts: [touch(account, { closedAt: date })] }), [save])

  const reopenAccount = useCallback((account: Account) => save({ accounts: [touch(account, { closedAt: '' })] }), [save])

  /** Its balances and the investments in it go too. */
  const deleteAccount = useCallback(
    (account: Account) =>
      save({
        accounts: [touch(account, { deleted: true })],
        balances: (derived.history.get(account.id) ?? []).map((e) => touch(e, { deleted: true })),
        investments: [...derived.activeInvestments, ...derived.redeemedInvestments]
          .filter((i) => i.accountId === account.id)
          .map((i) => touch(i, { deleted: true })),
      }),
    [save, derived],
  )

  const saveCard = useCallback(
    (input: CardInput, existing?: Account) =>
      save({ accounts: [existing ? touch(existing, input) : { ...newSyncable(), ...input, type: 'creditCard' }] }),
    [save],
  )

  const saveInvestment = useCallback(
    (input: InvestmentInput, existing?: Investment) =>
      save({
        investments: [
          existing ? touch(existing, input) : { ...newSyncable(), ...input, redeemedAt: '', redeemedAmount: 0 },
        ],
      }),
    [save],
  )

  const redeemInvestment = useCallback(
    (investment: Investment, redeemedAt: string, redeemedAmount: number) =>
      save({ investments: [touch(investment, { redeemedAt, redeemedAmount })] }),
    [save],
  )

  const deleteInvestment = useCallback(
    (investment: Investment) => save({ investments: [touch(investment, { deleted: true })] }),
    [save],
  )

  return {
    loading,
    ...derived,
    addAccount,
    updateAccount,
    addBalance,
    deleteBalance,
    closeAccount,
    reopenAccount,
    deleteAccount,
    saveCard,
    saveInvestment,
    redeemInvestment,
    deleteInvestment,
  }
}
