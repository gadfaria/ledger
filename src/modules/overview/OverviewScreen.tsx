import { useCallback, useMemo, useState } from 'react'
import { Line, LineChart, CartesianGrid, XAxis, YAxis, ReferenceLine } from 'recharts'
import { PageBody } from '@/components/app-layout'
import { SiteHeader } from '@/components/site-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Skeleton } from '@/components/ui/skeleton'
import { categoryLabel } from '@/domain/categories'
import { daysAgo, daysUntil, formatDate, formatMoney, formatMonth, formatSignedMoney, shiftMonth, today } from '@/lib/format'
import { useValuesHidden } from '@/lib/privacy'
import { cn } from '@/lib/utils'
import { buildStatement, type StatementView } from '@/modules/cards/statements'
import { accountName, cardLabel, type Account } from '@/modules/finance/types'
import { valueAt } from '@/modules/finance/net-worth'
import { useFinance } from '@/modules/finance/useFinance'
import { occurrencesIn, RECURRING_HREF } from '@/modules/recurring/types'
import { useRecurring } from '@/modules/recurring/useRecurring'
import { budgetLines, budgetTotals, spentByCategory, type BudgetLine } from '@/modules/transactions/budget'
import { BudgetDialog } from '@/modules/transactions/BudgetDialog'
import { monthEntries, statementsAround } from '@/modules/transactions/month-entries'
import { useBudgets } from '@/modules/transactions/useBudgets'
import { useTransactions } from '@/modules/transactions/useTransactions'
import { cumulativeByDay, dueSoon as dueWithin, monthBalance, nextStatements, type Due } from './overview-data'

/** Category colors for the statement breakdown; the last one is "the rest". */
const SLICE_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)']

const chartConfig = {
  current: { label: 'Este mês', color: 'var(--chart-1)' },
  previous: { label: 'Mês passado', color: 'var(--chart-5)' },
} satisfies ChartConfig

const shortDate = (iso: string) => formatDate(iso, { day: '2-digit', month: '2-digit' })

export function OverviewScreen() {
  // Re-render every amount when values are hidden or shown
  useValuesHidden()
  const finance = useFinance()
  const tx = useTransactions()
  const recurring = useRecurring()
  const budgets = useBudgets()
  const loading = finance.loading || tx.loading || recurring.loading || budgets.loading
  const [editingBudget, setEditingBudget] = useState(false)

  const now = today()
  const month = now.slice(0, 7)
  const day = Number(now.slice(8, 10))
  const lastMonth = shiftMonth(month, -1)

  const accounts = useMemo(() => [...finance.cards, ...finance.accounts], [finance.cards, finance.accounts])
  const statementOf = useCallback(
    (card: Account, m: string) => buildStatement(card, m, tx.transactions, tx.statements, recurring.all, now),
    [tx.transactions, tx.statements, recurring.all, now],
  )

  const spending = useMemo(() => {
    const entriesOf = (m: string) =>
      monthEntries(m, {
        transactions: tx.transactions,
        accounts,
        recurring: recurring.all,
        statements: statementsAround(finance.cards, m, tx.transactions, tx.statements, recurring.all, now),
      })
    const entries = entriesOf(month)
    const curNow = cumulativeByDay(entries, month)
    const curPrev = cumulativeByDay(entriesOf(lastMonth), lastMonth)
    const length = Math.max(curNow.length, curPrev.length)
    const points = Array.from({ length }, (_, i) => ({
      day: i + 1,
      current: i < day && i < curNow.length ? curNow[i] / 100 : null,
      previous: i < curPrev.length ? curPrev[i] / 100 : null,
    }))
    const soFar = curNow[day - 1] ?? 0
    const prevSoFar = curPrev[Math.min(day, curPrev.length) - 1] ?? 0
    return { entries, points, soFar, prevSoFar, monthTotal: curNow.at(-1) ?? 0 }
  }, [tx.transactions, tx.statements, accounts, recurring.all, finance.cards, now, month, lastMonth, day])

  const statements = useMemo(() => nextStatements(finance.cards, now, statementOf), [finance.cards, now, statementOf])
  const cardIds = useMemo(() => new Set(finance.cards.map((c) => c.id)), [finance.cards])
  const dueSoon = useMemo(
    () =>
      dueWithin(
        [lastMonth, month, shiftMonth(month, 1)].flatMap((m) => occurrencesIn(m, recurring.all, tx.transactions, cardIds, now)),
        statements,
        now,
      ),
    [recurring.all, tx.transactions, cardIds, statements, lastMonth, month, now],
  )
  const recent = tx.transactions.filter((t) => t.date <= now).slice(0, 7)
  const names = new Map(accounts.map((a) => [a.id, accountName(a)]))
  const balance = monthBalance(spending.entries, now)
  const limits = budgets.limitsOf(month)
  const lines = budgetLines(limits, spending.entries, now)
  const budget = budgetTotals(lines)
  const free = budget.limit - budget.spent - budget.scheduled
  const base30 = valueAt(finance.series, daysAgo(30))
  const delta30 = base30 === undefined ? null : finance.total - base30
  const pace = spending.prevSoFar > 0 ? Math.round(((spending.soFar - spending.prevSoFar) / spending.prevSoFar) * 100) : null
  const next = dueSoon.find((d) => d.dueDate >= now)

  const kpis: Kpi[] = [
    {
      label: 'Patrimônio',
      value: formatMoney(finance.total),
      note: delta30 === null ? 'sem histórico de 30 dias' : `${delta30 >= 0 ? '▲' : '▼'} ${formatMoney(Math.abs(delta30))} · 30d`,
      tone: delta30 === null ? undefined : delta30 >= 0 ? 'up' : 'down',
      href: '#/finance',
      wide: true,
    },
    {
      label: `Sobra em ${formatMonth(month, true)}`,
      value: formatMoney(balance.soFar),
      note: `prevista ${formatSignedMoney(balance.forecast)} no fim do mês`,
      tone: balance.soFar >= 0 ? 'up' : 'down',
      href: '#/transactions',
    },
    // With no budget, how this month's spending compares with last month's instead
    lines.length
      ? {
          label: 'Livre no orçamento',
          value: formatMoney(free),
          note: free >= 0 ? `${Math.round(((budget.spent + budget.scheduled) / budget.limit) * 100)}% de ${formatMoney(budget.limit)}` : 'acima do orçamento',
          tone: free >= 0 ? undefined : 'down',
          href: '#/transactions',
        }
      : {
          label: `Gasto em ${formatMonth(month, true)}`,
          value: formatMoney(spending.soFar),
          note: pace === null ? `previsto ${formatMoney(spending.monthTotal)}` : `${pace <= 0 ? '▼' : '▲'} ${Math.abs(pace)}% vs ${formatMonth(lastMonth, true)} no dia ${day}`,
          tone: pace === null ? undefined : pace <= 0 ? 'up' : 'down',
          href: '#/transactions',
        },
    {
      label: 'Próximas faturas',
      value: formatMoney(statements.reduce((s, r) => s + r.amount, 0)),
      note: statements.map((r) => r.card.name).join(' + ') || 'nenhum cartão',
      href: '#/cards',
    },
    {
      label: 'Próximo vencimento',
      value: next ? formatMoney(next.amount) : '—',
      note: next ? `${next.name} · ${inDays(next.dueDate)}` : 'nada nos próximos 30 dias',
      tone: next && daysUntil(next.dueDate) <= 3 ? 'warn' : undefined,
      href: next?.href ?? RECURRING_HREF,
    },
  ]

  return (
    <>
      <SiteHeader title="Início">
        <span className="font-mono text-sm text-muted-foreground uppercase">{formatMonth(month)}</span>
      </SiteHeader>
      <PageBody>
        <section className="mx-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border lg:mx-6 @3xl/main:grid-cols-3 @6xl/main:grid-cols-5">
          {kpis.map((kpi) => (
            <KpiCell key={kpi.label} kpi={kpi} loading={loading} />
          ))}
        </section>

        <div className="grid gap-4 px-4 lg:px-6 @5xl/main:grid-cols-[1.9fr_1fr]">
          <Card>
            <CardHeader>
              <CardTitle>Gasto acumulado no mês</CardTitle>
              <CardDescription>Compras e recorrentes por dia, comparado com {formatMonth(lastMonth)}</CardDescription>
            </CardHeader>
            <CardContent className="px-2 sm:px-6">
              {loading ? (
                <Skeleton className="h-[230px] w-full" />
              ) : (
                <ChartContainer config={chartConfig} className="aspect-auto h-[230px] w-full">
                  <LineChart data={spending.points} margin={{ left: 4, right: 4, top: 8 }}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} interval={6} className="font-mono" />
                    <YAxis hide />
                    <ReferenceLine x={day} stroke="var(--border)" strokeDasharray="2 4" />
                    <ChartTooltip
                      cursor={false}
                      content={
                        <ChartTooltipContent
                          labelFormatter={(_, payload) => `Dia ${payload?.[0]?.payload?.day ?? ''}`}
                          formatter={(value, name) => (
                            <div className="flex w-full items-center justify-between gap-4">
                              <span className="text-muted-foreground">{chartConfig[name as keyof typeof chartConfig]?.label}</span>
                              <span className="font-mono font-medium tabular-nums">{formatMoney(Math.round(Number(value) * 100))}</span>
                            </div>
                          )}
                          indicator="line"
                        />
                      }
                    />
                    <Line dataKey="previous" type="stepAfter" stroke="var(--color-previous)" strokeWidth={2} strokeDasharray="5 5" dot={false} />
                    <Line dataKey="current" type="stepAfter" stroke="var(--color-current)" strokeWidth={2.5} dot={false} connectNulls={false} />
                  </LineChart>
                </ChartContainer>
              )}
              <div className="mt-2 flex gap-5 px-4 font-mono text-xs text-muted-foreground sm:px-0">
                <span className="flex items-center gap-2">
                  <span className="h-0.5 w-4 bg-chart-1" /> {formatMonth(month, true)}
                </span>
                <span className="flex items-center gap-2">
                  <span className="w-4 border-t-2 border-dashed border-chart-5" /> {formatMonth(lastMonth, true)}
                </span>
              </div>
            </CardContent>
          </Card>

          <StatementPanel loading={loading} statements={statements} />
        </div>

        <div className="px-4 lg:px-6">
          <BudgetCard loading={loading} month={month} lines={lines} onEdit={() => setEditingBudget(true)} />
        </div>

        <div className="grid gap-4 px-4 lg:px-6 @5xl/main:grid-cols-[1.9fr_1fr]">
          <Card>
            <CardHeader>
              <CardTitle>Últimos lançamentos</CardTitle>
              <CardAction>
                <Button variant="link" size="sm" asChild className="h-auto p-0">
                  <a href="#/transactions">Ver todos →</a>
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-48 w-full" />
              ) : recent.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Nenhum lançamento ainda. Importe a fatura do Nubank em{' '}
                  <a href="#/cards" className="text-primary underline-offset-4 hover:underline">
                    Cartões
                  </a>
                  .
                </p>
              ) : (
                <ul className="text-sm">
                  {recent.map((t) => (
                    <li key={t.id} className="grid grid-cols-[3.5rem_1fr_auto] items-center gap-3 border-t py-2 first:border-t-0 sm:grid-cols-[3.5rem_1fr_9rem_7rem]">
                      <span className="font-mono text-muted-foreground">{shortDate(t.date)}</span>
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">
                          {t.description}
                          {t.installment && (
                            <span className="ml-2 font-mono text-xs text-muted-foreground">
                              {t.installment.number}/{t.installment.count}
                            </span>
                          )}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">{names.get(t.accountId)}</span>
                      </span>
                      <span className="hidden truncate text-muted-foreground sm:block">{t.kind === 'transfer' ? 'Transferência' : categoryLabel(t.category)}</span>
                      <span className={cn('text-right tabular-nums', t.kind === 'income' && 'text-primary', t.kind === 'transfer' && 'text-muted-foreground')}>
                        {t.kind === 'income' ? '+' : ''}
                        {formatMoney(t.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>A pagar</CardTitle>
              <CardDescription>Próximos 30 dias</CardDescription>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-48 w-full" />
              ) : dueSoon.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Nada a pagar nos próximos 30 dias.</p>
              ) : (
                <ul className="text-sm">
                  {dueSoon.slice(0, 7).map((due) => (
                    <DueRow key={due.key} due={due} now={now} />
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </PageBody>

      <BudgetDialog
        open={editingBudget}
        onOpenChange={setEditingBudget}
        month={month}
        limits={limits}
        spent={spentByCategory(spending.entries)}
        onSubmit={(next) => budgets.setLimits(month, next)}
      />
    </>
  )
}

/** The month's budget, one bar per category: spent, then what is still scheduled. */
function BudgetCard({ loading, month, lines, onEdit }: { loading: boolean; month: string; lines: BudgetLine[]; onEdit: () => void }) {
  const total = budgetTotals(lines)
  return (
    <Card>
      <CardHeader>
        <CardTitle>Orçamento de {formatMonth(month).split(' ')[0]}</CardTitle>
        <CardDescription>
          {lines.length
            ? `${formatMoney(total.spent)} gastos${total.scheduled ? ` e ${formatMoney(total.scheduled)} previstos` : ''}, de ${formatMoney(total.limit)}`
            : 'Defina um limite por categoria para acompanhar o mês.'}
        </CardDescription>
        <CardAction>
          <Button variant={lines.length ? 'ghost' : 'outline'} size="sm" onClick={onEdit} disabled={loading}>
            {lines.length ? 'Editar' : 'Definir orçamento'}
          </Button>
        </CardAction>
      </CardHeader>
      {(loading || lines.length > 0) && (
        <CardContent>
          {loading ? (
            <Skeleton className="h-32 w-full" />
          ) : (
            <ul className="grid gap-x-8 gap-y-4 @xl/main:grid-cols-2 @5xl/main:grid-cols-3">
              {lines.map((line) => (
                <BudgetRow key={line.category} line={line} />
              ))}
            </ul>
          )}
          {!loading && (
            <div className="mt-4 flex gap-5 font-mono text-xs text-muted-foreground">
              <span className="flex items-center gap-2">
                <span className="h-1.5 w-4 rounded-full bg-primary" /> gasto
              </span>
              <span className="flex items-center gap-2">
                <span className="h-1.5 w-4 rounded-full bg-primary/35" /> previsto
              </span>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  )
}

function BudgetRow({ line }: { line: BudgetLine }) {
  const used = line.spent + line.scheduled
  const over = used > line.limit
  // Past the limit the bar is the whole amount, so the limit shows as a mark inside it
  const scale = Math.max(used, line.limit)
  const width = (cents: number) => `${(cents / scale) * 100}%`
  return (
    <li className="flex flex-col gap-1.5 text-sm">
      <span className="flex items-baseline justify-between gap-2">
        <span className="truncate">{categoryLabel(line.category)}</span>
        <span className={cn('shrink-0 tabular-nums', over && 'text-destructive')}>
          {formatMoney(used)}
          <span className="text-xs text-muted-foreground"> de {formatMoney(line.limit)}</span>
        </span>
      </span>
      <span className="relative flex h-1.5 overflow-hidden rounded-full bg-accent">
        <span className={cn('h-full bg-primary', over && 'bg-destructive')} style={{ width: width(line.spent) }} />
        <span className={cn('h-full bg-primary/35', over && 'bg-destructive/35')} style={{ width: width(line.scheduled) }} />
        {over && <span className="absolute inset-y-0 w-0.5 bg-background" style={{ left: width(line.limit) }} />}
      </span>
      <span className="text-xs text-muted-foreground">
        {over ? `${formatMoney(used - line.limit)} acima` : `${formatMoney(line.limit - used)} livres`}
        {line.scheduled > 0 && ` · ${formatMoney(line.scheduled)} previstos`}
      </span>
    </li>
  )
}

interface Kpi {
  label: string
  value: string
  note: string
  tone?: 'up' | 'down' | 'warn'
  href: string
  /** Two columns wide until the strip has room for all five */
  wide?: boolean
}

function KpiCell({ kpi, loading }: { kpi: Kpi; loading: boolean }) {
  return (
    <a
      href={kpi.href}
      className={cn('flex min-w-0 flex-col gap-1.5 bg-card p-3 transition-colors hover:bg-accent/40 sm:p-4', kpi.wide && 'col-span-2 @6xl/main:col-span-1')}
    >
      <span className="truncate text-xs tracking-wider text-muted-foreground uppercase">{kpi.label}</span>
      {loading ? (
        <Skeleton className="h-7 w-28" />
      ) : (
        <span className="truncate text-lg font-semibold tabular-nums sm:text-xl">{kpi.value}</span>
      )}
      <span
        className={cn(
          'truncate font-mono text-xs text-muted-foreground',
          kpi.tone === 'up' && 'text-primary',
          kpi.tone === 'down' && 'text-destructive',
          kpi.tone === 'warn' && 'text-chart-3',
        )}
      >
        {loading ? ' ' : kpi.note}
      </span>
    </a>
  )
}

function StatementPanel({ loading, statements }: { loading: boolean; statements: StatementView[] }) {
  const [main, ...others] = statements
  if (loading) {
    return (
      <Card>
        <CardContent>
          <Skeleton className="h-64 w-full" />
        </CardContent>
      </Card>
    )
  }
  if (!main) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Cartões</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Nenhuma fatura em aberto.{' '}
          <a href="#/cards" className="text-primary underline-offset-4 hover:underline">
            Cadastrar um cartão
          </a>
        </CardContent>
      </Card>
    )
  }

  const card = main.card.card
  const limitShare = card?.limit ? Math.min(100, Math.round((main.amount / card.limit) * 100)) : null
  const slices = statementSlices(main)

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <a href={`#/cards/${main.card.id}`} className="hover:text-primary">
            {cardLabel(main.card) || main.card.name}
          </a>
        </CardTitle>
        <CardAction>
          <span className="font-mono text-xs text-muted-foreground">{inDays(main.dueDate)}</span>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div>
          <p className="text-3xl font-semibold tabular-nums">{formatMoney(main.amount)}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Fatura de {formatMonth(main.month)} · {main.status === 'open' ? 'aberta' : main.status === 'overdue' ? 'atrasada' : 'fechada'} · vence{' '}
            {shortDate(main.dueDate)}
          </p>
        </div>
        {limitShare !== null && card && (
          <div className="flex flex-col gap-1.5">
            <div className="h-2 rounded-full bg-accent" role="img" aria-label={`${limitShare}% do limite`}>
              <div className="h-2 rounded-full bg-primary" style={{ width: `${limitShare}%` }} />
            </div>
            <div className="flex justify-between font-mono text-xs text-muted-foreground">
              <span>{limitShare}% do limite</span>
              <span className="tabular-nums">{formatMoney(card.limit)}</span>
            </div>
          </div>
        )}
        {slices.length > 0 && (
          <>
            <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-sm" aria-hidden="true">
              {slices.map((slice, i) => (
                <div key={slice.label} style={{ flex: slice.amount, background: SLICE_COLORS[i] }} />
              ))}
            </div>
            <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
              {slices.map((slice, i) => (
                <li key={slice.label} className="flex min-w-0 items-center gap-1.5">
                  <span className="size-2 shrink-0 rounded-[2px]" style={{ background: SLICE_COLORS[i] }} />
                  <span className="truncate text-muted-foreground">{slice.label}</span>
                  <span className="ml-auto tabular-nums">{formatMoney(slice.amount)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {others.map((row) => (
          <a key={row.card.id} href={`#/cards/${row.card.id}`} className="flex items-center justify-between border-t pt-3 text-sm hover:text-primary">
            <span>
              {row.card.name} <span className="font-mono text-xs text-muted-foreground">· vence {shortDate(row.dueDate)}</span>
            </span>
            <span className="tabular-nums">{formatMoney(row.amount)}</span>
          </a>
        ))}
      </CardContent>
    </Card>
  )
}

/** The statement split by purchase category: the top four, then everything else. */
function statementSlices(row: StatementView): { label: string; amount: number }[] {
  const totals = new Map<string, number>()
  const add = (label: string, amount: number) => totals.set(label, (totals.get(label) ?? 0) + amount)
  for (const t of row.transactions) add(categoryLabel(t.category), t.kind === 'income' ? -t.amount : t.amount)
  for (const c of row.charges) add(categoryLabel(c.item.category), c.item.amount)
  const sorted = [...totals].map(([label, amount]) => ({ label, amount })).sort((a, b) => b.amount - a.amount)
  const top = sorted.slice(0, 4)
  const rest = row.amount - top.reduce((s, x) => s + x.amount, 0)
  // Smaller categories plus whatever the statement has beyond its registered purchases
  if (rest > 0) top.push({ label: 'Outros', amount: rest })
  return top.filter((s) => s.amount > 0)
}

function DueRow({ due, now }: { due: Due; now: string }) {
  const overdue = due.dueDate < now
  return (
    <li className="border-t first:border-t-0">
      <a href={due.href} className="grid grid-cols-[3rem_1fr_auto] items-center gap-3 py-2 hover:text-primary">
        <span className={cn('font-mono', overdue ? 'text-destructive' : 'text-muted-foreground')}>{shortDate(due.dueDate)}</span>
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate">{due.name}</span>
          {overdue && <Badge variant="destructive">atrasada</Badge>}
          {due.estimated && !overdue && <span className="text-xs text-muted-foreground">estimado</span>}
        </span>
        <span className="tabular-nums">{formatMoney(due.amount)}</span>
      </a>
    </li>
  )
}

function inDays(iso: string): string {
  const n = daysUntil(iso)
  if (n < 0) return `atrasada há ${-n} ${n === -1 ? 'dia' : 'dias'}`
  if (n === 0) return 'vence hoje'
  if (n === 1) return 'amanhã'
  return `em ${n} dias`
}

