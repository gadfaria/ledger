import { useMemo, useState } from 'react'
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon, SearchIcon, XIcon } from 'lucide-react'
import { PageBody } from '@/components/app-layout'
import { SiteHeader } from '@/components/site-header'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { categoryLabel } from '@/domain/categories'
import { currentMonth, formatDate, formatMoney, formatMonth, shiftMonth, today } from '@/lib/format'
import { navigate } from '@/lib/navigate'
import { useValuesHidden } from '@/lib/privacy'
import { cn } from '@/lib/utils'
import { normalize } from '@/modules/cards/nubank-import'
import { useSubscriptions } from '@/modules/expenses/useSubscriptions'
import { useBills } from '@/modules/expenses/useBills'
import { useFinance } from '@/modules/finance/useFinance'
import { accountName, monthEntries, statementsAround, totals, type Entry } from './month-entries'
import { TransactionFormDialog } from './TransactionFormDialog'
import type { Transaction } from './types'
import { useTransactions } from './useTransactions'

const ALL = 'all'
const UNITEMIZED = 'unitemized'

/** Lançamentos: everything that came in or went out in a month, one list. */
export function TransactionsScreen() {
  useValuesHidden()
  const finance = useFinance()
  const tx = useTransactions()
  const bills = useBills()
  const { monthRows } = bills
  const subs = useSubscriptions()
  const loading = finance.loading || tx.loading || bills.loading || subs.loading
  const now = today()

  const [month, setMonth] = useState(currentMonth())
  const [query, setQuery] = useState('')
  const [accountFilter, setAccountFilter] = useState(ALL)
  const [categoryFilter, setCategoryFilter] = useState(ALL)
  const [dialog, setDialog] = useState<{ group?: Transaction[] } | null>(null)
  const [deleting, setDeleting] = useState<Transaction | null>(null)

  const accounts = useMemo(() => [...finance.cards, ...finance.accounts], [finance.cards, finance.accounts])
  const entries = useMemo(
    () =>
      monthEntries(month, {
        transactions: tx.transactions,
        accounts,
        billRows: monthRows(month),
        subscriptions: subs.all,
        statements: statementsAround(finance.cards, month, tx.transactions, tx.statements, subs.all, now),
      }),
    [month, tx.transactions, tx.statements, accounts, monthRows, subs.all, finance.cards, now],
  )

  const filtered = entries.filter((e) => {
    if (accountFilter !== ALL && e.accountId !== accountFilter) return false
    if (categoryFilter !== ALL && (e.category ?? UNITEMIZED) !== categoryFilter) return false
    const q = normalize(query.trim())
    return !q || normalize(`${e.description} ${e.origin} ${e.category ? categoryLabel(e.category) : ''}`).includes(q)
  })
  const { spent, received } = totals(filtered)
  const days = groupByDay(filtered)

  const byCategory = new Map<string, number>()
  for (const e of entries) {
    if (e.kind !== 'expense' || (accountFilter !== ALL && e.accountId !== accountFilter)) continue
    const key = e.category ?? UNITEMIZED
    byCategory.set(key, (byCategory.get(key) ?? 0) + e.amount)
  }
  const categories = [...byCategory].sort((a, b) => b[1] - a[1])
  const max = categories[0]?.[1] ?? 0
  const filtering = query !== '' || accountFilter !== ALL || categoryFilter !== ALL

  const open = (e: Entry) => (e.transaction ? setDialog({ group: tx.groupOf(e.transaction) }) : e.href && navigate(e.href))

  return (
    <>
      <SiteHeader title="Lançamentos">
        <Button size="sm" onClick={() => setDialog({})} disabled={loading}>
          <PlusIcon />
          <span className="hidden sm:inline">Novo lançamento</span>
          <span className="sm:hidden">Novo</span>
        </Button>
      </SiteHeader>
      <PageBody>
        <div className="flex flex-wrap items-center gap-2 px-4 lg:px-6">
          <Button variant="outline" size="icon" className="size-8" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mês anterior">
            <ChevronLeftIcon />
          </Button>
          <h2 className="min-w-40 text-center text-base font-medium first-letter:uppercase">{formatMonth(month)}</h2>
          <Button variant="outline" size="icon" className="size-8" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Próximo mês">
            <ChevronRightIcon />
          </Button>
          {month !== currentMonth() && (
            <Button variant="ghost" size="sm" onClick={() => setMonth(currentMonth())}>
              Mês atual
            </Button>
          )}
        </div>

        <section className="mx-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3 lg:mx-6">
          <Stat label="Saídas" value={formatMoney(spent)} loading={loading} />
          <Stat label="Entradas" value={formatMoney(received)} loading={loading} tone="up" />
          <Stat
            label="Saldo do mês"
            value={formatMoney(received - spent)}
            loading={loading}
            tone={received - spent >= 0 ? 'up' : 'down'}
            className="col-span-2 sm:col-span-1"
          />
        </section>

        <div className="grid gap-4 px-4 lg:px-6 @5xl/main:grid-cols-[1fr_20rem]">
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-48 flex-1">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar" className="pl-8" aria-label="Buscar lançamentos" />
              </div>
              <Select value={accountFilter} onValueChange={setAccountFilter}>
                <SelectTrigger className="w-48" aria-label="Conta ou cartão">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Todas as contas</SelectItem>
                  {finance.cards.length > 0 && (
                    <SelectGroup>
                      <SelectLabel>Cartões</SelectLabel>
                      {finance.cards.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {accountName(a)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                  {finance.accounts.length > 0 && (
                    <SelectGroup>
                      <SelectLabel>Contas</SelectLabel>
                      {finance.accounts.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {accountName(a)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                </SelectContent>
              </Select>
              {filtering && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9"
                  onClick={() => {
                    setQuery('')
                    setAccountFilter(ALL)
                    setCategoryFilter(ALL)
                  }}
                >
                  <XIcon />
                  Limpar
                  {categoryFilter !== ALL && ` · ${categoryFilter === UNITEMIZED ? 'Não detalhado' : categoryLabel(categoryFilter)}`}
                </Button>
              )}
            </div>

            {loading ? (
              <Skeleton className="h-96 w-full" />
            ) : days.length === 0 ? (
              <Card>
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  {filtering ? 'Nada encontrado com esses filtros.' : 'Nenhum lançamento neste mês. Importe a fatura do cartão ou adicione um lançamento.'}
                </CardContent>
              </Card>
            ) : (
              <div className="overflow-hidden rounded-xl border bg-card">
                {days.map(({ date, items }) => (
                  <section key={date}>
                    <header className="flex items-center justify-between border-b bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
                      <span className="first-letter:uppercase">
                        {date === UNITEMIZED ? 'Sem data' : formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' })}
                        {date !== UNITEMIZED && date > now && ' · previsto'}
                      </span>
                      {totals(items).spent > 0 && <span className="font-mono tabular-nums">{formatMoney(totals(items).spent)}</span>}
                    </header>
                    <ul>
                      {items.map((e) => (
                        <li key={e.key} className="border-b last:border-b-0">
                          <button type="button" onClick={() => open(e)} className="flex w-full items-center gap-4 px-4 py-2.5 text-left text-sm hover:bg-accent/30">
                            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                              <span className="flex min-w-0 items-center gap-2">
                                <span className="truncate font-medium">{e.description}</span>
                                {e.note && <span className="shrink-0 font-mono text-xs text-muted-foreground">{e.note}</span>}
                              </span>
                              <span className="truncate text-xs text-muted-foreground">
                                {e.category ? categoryLabel(e.category) : 'Não detalhado'}
                                {e.origin && ` · ${e.origin}`}
                              </span>
                            </span>
                            <span className={cn('shrink-0 tabular-nums', e.kind === 'income' && 'text-primary', e.estimated && 'text-muted-foreground')}>
                              {e.kind === 'income' ? '+' : ''}
                              {formatMoney(e.amount)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </div>

          <Card className="self-start">
            <CardHeader>
              <CardTitle>Para onde foi</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-1">
              {loading ? (
                <Skeleton className="h-48 w-full" />
              ) : categories.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhuma saída neste mês.</p>
              ) : (
                categories.map(([key, amount]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCategoryFilter(categoryFilter === key ? ALL : key)}
                    aria-pressed={categoryFilter === key}
                    className={cn('flex flex-col gap-1.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/40', categoryFilter === key && 'bg-accent')}
                  >
                    <span className="flex justify-between gap-2">
                      <span className="truncate">{key === UNITEMIZED ? 'Não detalhado' : categoryLabel(key)}</span>
                      <span className="tabular-nums text-muted-foreground">{formatMoney(amount)}</span>
                    </span>
                    <span className="h-1.5 rounded-full bg-accent">
                      <span className="block h-1.5 rounded-full bg-primary" style={{ width: `${max ? Math.max(2, (amount / max) * 100) : 0}%` }} />
                    </span>
                  </button>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </PageBody>

      <TransactionFormDialog
        open={dialog !== null && deleting === null}
        onOpenChange={(o) => !o && setDialog(null)}
        accounts={accounts}
        defaultAccountId={accountFilter !== ALL ? accountFilter : undefined}
        group={dialog?.group}
        onSubmit={(input) => tx.savePurchase(input, dialog?.group?.[0])}
        onDelete={setDeleting}
      />
      <AlertDialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir lançamento?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.installment ? `${deleting.description} e as ${deleting.installment.count} parcelas serão removidos.` : deleting?.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={async () => {
                if (deleting && (await tx.deleteTransaction(deleting))) setDialog(null)
                setDeleting(null)
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function Stat({ label, value, loading, tone, className }: { label: string; value: string; loading: boolean; tone?: 'up' | 'down'; className?: string }) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1 bg-card p-3 sm:p-4', className)}>
      <span className="truncate text-xs tracking-wider text-muted-foreground uppercase">{label}</span>
      {loading ? (
        <Skeleton className="h-7 w-24" />
      ) : (
        <span className={cn('truncate text-lg font-semibold tabular-nums sm:text-xl', tone === 'up' && 'text-primary', tone === 'down' && 'text-destructive')}>{value}</span>
      )}
    </div>
  )
}

/** Entries by day, newest first; the undated part of statements last. */
function groupByDay(entries: Entry[]): { date: string; items: Entry[] }[] {
  const days = new Map<string, Entry[]>()
  for (const e of entries) {
    const key = e.undated ? UNITEMIZED : e.date
    days.set(key, [...(days.get(key) ?? []), e])
  }
  return [...days].map(([date, items]) => ({ date, items })).sort((a, b) => (a.date === UNITEMIZED ? 1 : b.date === UNITEMIZED ? -1 : b.date.localeCompare(a.date)))
}
