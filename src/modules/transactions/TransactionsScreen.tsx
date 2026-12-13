import { useMemo, useState } from 'react'
import { ChevronLeftIcon, ChevronRightIcon, FileUpIcon, PlusIcon, SearchIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { PageBody } from '@/components/app-layout'
import { SiteHeader } from '@/components/site-header'
import { Stat, StatStrip } from '@/components/stat'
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
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { categoryLabel } from '@/domain/categories'
import { normalize } from '@/lib/csv'
import { currentMonth, formatDate, formatMoney, formatMonth, shiftMonth, today } from '@/lib/format'
import { navigate } from '@/lib/navigate'
import { useValuesHidden } from '@/lib/privacy'
import { cn } from '@/lib/utils'
import { AccountSelect } from '@/modules/finance/AccountSelect'
import { accountName } from '@/modules/finance/types'
import { useFinance } from '@/modules/finance/useFinance'
import { useRecurring } from '@/modules/recurring/useRecurring'
import { BankImportDialog } from './BankImportDialog'
import { spentByCategory } from './budget'
import { BudgetDialog } from './BudgetDialog'
import { monthEntries, statementsAround, totals, type Entry } from './month-entries'
import { TransactionFormDialog } from './TransactionFormDialog'
import type { Transaction } from './types'
import { useBudgets } from './useBudgets'
import { useTransactions } from './useTransactions'

const ALL = 'all'
const UNITEMIZED = 'unitemized'

/** Lançamentos: everything that came in or went out in a month, one list. */
export function TransactionsScreen() {
  useValuesHidden()
  const finance = useFinance()
  const tx = useTransactions()
  const recurring = useRecurring()
  const budgets = useBudgets()
  const loading = finance.loading || tx.loading || recurring.loading || budgets.loading
  const now = today()

  const [month, setMonth] = useState(currentMonth())
  const [query, setQuery] = useState('')
  const [accountFilter, setAccountFilter] = useState(ALL)
  const [categoryFilter, setCategoryFilter] = useState(ALL)
  const [dialog, setDialog] = useState<{ group?: Transaction[] } | null>(null)
  const [deleting, setDeleting] = useState<Transaction | null>(null)
  const [editingBudget, setEditingBudget] = useState(false)
  const [importing, setImporting] = useState(false)

  const accounts = useMemo(() => [...finance.cards, ...finance.accounts], [finance.cards, finance.accounts])
  const entries = useMemo(
    () =>
      monthEntries(month, {
        transactions: tx.transactions,
        accounts,
        recurring: recurring.all,
        statements: statementsAround(finance.cards, month, tx.transactions, tx.statements, recurring.all, now),
      }),
    [month, tx.transactions, tx.statements, accounts, recurring.all, finance.cards, now],
  )

  const filtered = entries.filter((e) => {
    if (accountFilter !== ALL && e.accountId !== accountFilter && e.toAccountId !== accountFilter) return false
    // Transfers have no category: a category filter leaves them out
    if (categoryFilter !== ALL && (e.kind === 'transfer' || (e.category ?? UNITEMIZED) !== categoryFilter)) return false
    const q = normalize(query.trim())
    return !q || normalize(`${e.description} ${e.origin} ${entryLabel(e)}`).includes(q)
  })
  const { spent, received } = totals(filtered)
  const days = groupByDay(filtered)

  // Limits are for all accounts, so they only show without an account filter
  const limits = accountFilter === ALL ? budgets.limitsOf(month) : new Map<string, number>()
  const byCategory = new Map<string, number>([...limits.keys()].map((category) => [category, 0]))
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
        <Button size="sm" variant="outline" onClick={() => setImporting(true)} disabled={loading} aria-label="Importar extrato">
          <FileUpIcon />
          <span className="hidden sm:inline">Importar extrato</span>
        </Button>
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

        <StatStrip className="grid-cols-2 sm:grid-cols-3">
          <Stat label="Saídas" value={formatMoney(spent)} loading={loading} />
          <Stat label="Entradas" value={formatMoney(received)} loading={loading} tone="up" />
          <Stat
            label="Saldo do mês"
            value={formatMoney(received - spent)}
            loading={loading}
            tone={received - spent >= 0 ? 'up' : 'down'}
            className="col-span-2 sm:col-span-1"
          />
        </StatStrip>

        <div className="grid gap-4 px-4 lg:px-6 @5xl/main:grid-cols-[1fr_20rem]">
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-48 flex-1">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar" className="pl-8" aria-label="Buscar lançamentos" />
              </div>
              <AccountSelect
                value={accountFilter}
                onChange={setAccountFilter}
                accounts={accounts}
                emptyValue={ALL}
                emptyLabel="Todas as contas"
                withClosed
                className="w-48"
                aria-label="Conta ou cartão"
              />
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
                                {entryLabel(e)}
                                {e.origin && ` · ${e.origin}`}
                              </span>
                            </span>
                            <span
                              className={cn(
                                'shrink-0 tabular-nums',
                                e.kind === 'income' && 'text-primary',
                                (e.estimated || e.kind === 'transfer') && 'text-muted-foreground',
                              )}
                            >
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
              <CardAction>
                <Button variant="ghost" size="sm" className="-my-1 h-7" onClick={() => setEditingBudget(true)} disabled={loading}>
                  Orçamento
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="flex flex-col gap-1">
              {loading ? (
                <Skeleton className="h-48 w-full" />
              ) : categories.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhuma saída neste mês.</p>
              ) : (
                categories.map(([key, amount]) => {
                  const limit = limits.get(key)
                  const over = limit !== undefined && amount > limit
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setCategoryFilter(categoryFilter === key ? ALL : key)}
                      aria-pressed={categoryFilter === key}
                      className={cn('flex flex-col gap-1.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/40', categoryFilter === key && 'bg-accent')}
                    >
                      <span className="flex justify-between gap-2">
                        <span className="truncate">{key === UNITEMIZED ? 'Não detalhado' : categoryLabel(key)}</span>
                        <span className={cn('shrink-0 tabular-nums text-muted-foreground', over && 'text-destructive')}>{formatMoney(amount)}</span>
                      </span>
                      <span className="h-1.5 rounded-full bg-accent">
                        <span
                          className={cn('block h-1.5 rounded-full bg-primary', over && 'bg-destructive')}
                          style={{ width: `${max && amount ? Math.max(2, (amount / max) * 100) : 0}%` }}
                        />
                      </span>
                      {limit !== undefined && (
                        <span className={cn('text-xs text-muted-foreground', over && 'text-destructive')}>
                          de {formatMoney(limit)} · {over ? `${formatMoney(amount - limit)} acima` : `${formatMoney(limit - amount)} livres`}
                        </span>
                      )}
                    </button>
                  )
                })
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
        isStatementPaid={tx.isStatementPaid}
        onSubmit={(input) => tx.savePurchase(input, dialog?.group?.[0])}
        onDelete={setDeleting}
      />
      <BankImportDialog
        open={importing}
        onOpenChange={setImporting}
        accounts={accounts}
        accountId={accountFilter !== ALL ? accountFilter : undefined}
        transactions={tx.transactions}
        recurring={recurring.all}
        isStatementPaid={tx.isStatementPaid}
        lastBalanceDate={(id) => finance.history.get(id)?.[0]?.date}
        onImport={async (account, writes, balance) => {
          const ok = (!writes.length || (await tx.importBankStatement(writes))) && (!balance || (await finance.addBalance(account.id, balance.amount, balance.date)))
          if (ok) {
            const count = writes.length
            toast.success(count ? `${count} ${count === 1 ? 'lançamento importado' : 'lançamentos importados'}` : 'Saldo atualizado', {
              description: accountName(account),
            })
            // Show the newest month imported, on that account
            const newest = writes.map((w) => ('input' in w ? w.input.date : w.changes.date ?? '')).sort().at(-1)
            if (newest) setMonth(newest.slice(0, 7))
            setAccountFilter(account.id)
          }
          return ok
        }}
      />
      <BudgetDialog
        open={editingBudget}
        onOpenChange={setEditingBudget}
        month={month}
        limits={budgets.limitsOf(month)}
        spent={spentByCategory(entries)}
        onSubmit={(next) => budgets.setLimits(month, next)}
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

/** What an entry is: its category, a transfer, or the part of a statement with no transactions. */
function entryLabel(e: Entry): string {
  if (e.kind === 'transfer') return 'Transferência'
  return e.category ? categoryLabel(e.category) : 'Não detalhado'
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
