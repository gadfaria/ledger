import { useCallback, useMemo } from 'react'
import { Line, LineChart, CartesianGrid, XAxis, YAxis, ReferenceLine } from 'recharts'
import { PageBody } from '@/components/app-layout'
import { SiteHeader } from '@/components/site-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Skeleton } from '@/components/ui/skeleton'
import { daysAgo, daysUntil, formatDate, formatMoney, formatMonth, shiftMonth, today } from '@/lib/format'
import { useValuesHidden } from '@/lib/privacy'
import { cn } from '@/lib/utils'
import { monthEntries } from '../expenses/month-entries'
import { billHref, cardLabel, PURCHASE_CATEGORIES } from '../expenses/types'
import { useBills, type MonthRow } from '../expenses/useBills'
import { useSubscriptions } from '../expenses/useSubscriptions'
import { useFinance, valueAt } from '../finance/useFinance'
import { cumulativeByDay, openStatements, upcoming } from './overview-data'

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
  const bills = useBills()
  const subs = useSubscriptions()
  const loading = finance.loading || bills.loading || subs.loading

  const now = today()
  const month = now.slice(0, 7)
  const day = Number(now.slice(8, 10))
  const lastMonth = shiftMonth(month, -1)

  const { monthRows: rowsWith } = bills
  // Statements include the subscriptions charged to each card
  const monthRows = useCallback((m: string) => rowsWith(m, subs.all), [rowsWith, subs.all])

  const spending = useMemo(() => {
    const entriesNow = monthEntries(monthRows, bills.bills, bills.purchases, subs.all, month)
    const curNow = cumulativeByDay(entriesNow, month)
    const curPrev = cumulativeByDay(monthEntries(monthRows, bills.bills, bills.purchases, subs.all, lastMonth), lastMonth)
    const length = Math.max(curNow.length, curPrev.length)
    const points = Array.from({ length }, (_, i) => ({
      day: i + 1,
      current: i < day && i < curNow.length ? curNow[i] / 100 : null,
      previous: i < curPrev.length ? curPrev[i] / 100 : null,
    }))
    const soFar = curNow[day - 1] ?? 0
    const prevSoFar = curPrev[Math.min(day, curPrev.length) - 1] ?? 0
    const monthTotal = entriesNow.reduce((s, e) => s + e.amount, 0)
    return { points, soFar, prevSoFar, monthTotal }
  }, [monthRows, bills.bills, bills.purchases, subs.all, month, lastMonth, day])

  const statements = useMemo(() => openStatements(monthRows, month), [monthRows, month])
  const dueSoon = useMemo(() => upcoming(monthRows, now), [monthRows, now])
  const invested = finance.activeInvestments.reduce((s, i) => s + i.amount, 0)
  const base30 = valueAt(finance.series, daysAgo(30))
  const delta30 = base30 === undefined ? null : finance.total - base30
  const pace = spending.prevSoFar > 0 ? Math.round(((spending.soFar - spending.prevSoFar) / spending.prevSoFar) * 100) : null
  const next = dueSoon.find((row) => row.dueDate >= now)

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
      label: 'Investido',
      value: formatMoney(invested),
      note: `${finance.activeInvestments.length} ${finance.activeInvestments.length === 1 ? 'aplicação' : 'aplicações'}`,
      href: '#/finance',
    },
    {
      label: `Gasto em ${formatMonth(month, true)}`,
      value: formatMoney(spending.soFar),
      note: pace === null ? `previsto ${formatMoney(spending.monthTotal)}` : `${pace <= 0 ? '▼' : '▲'} ${Math.abs(pace)}% vs ${formatMonth(lastMonth, true)} no dia ${day}`,
      tone: pace === null ? undefined : pace <= 0 ? 'up' : 'down',
      href: '#/expenses',
    },
    {
      label: 'Próximas faturas',
      value: formatMoney(statements.reduce((s, r) => s + r.amount, 0)),
      note: statements.map((r) => r.bill.name).join(' + ') || 'nenhum cartão',
      href: '#/expenses/cards',
    },
    {
      label: 'Próximo vencimento',
      value: next ? formatMoney(next.amount) : '—',
      note: next ? `${next.bill.name} · ${inDays(next.dueDate)}` : 'nada nos próximos 30 dias',
      tone: next && daysUntil(next.dueDate) <= 3 ? 'warn' : undefined,
      href: '#/expenses/list',
    },
  ]

  return (
    <>
      <SiteHeader title="Visão geral">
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
              <CardDescription>Compras, contas e assinaturas por dia, comparado com {formatMonth(lastMonth)}</CardDescription>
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

        <div className="grid gap-4 px-4 lg:px-6 @5xl/main:grid-cols-[1.9fr_1fr]">
          <Card>
            <CardHeader>
              <CardTitle>Últimos lançamentos</CardTitle>
              <CardAction>
                <Button variant="link" size="sm" asChild className="h-auto p-0">
                  <a href="#/expenses/cards">Importar fatura CSV →</a>
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-48 w-full" />
              ) : bills.purchases.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma compra no cartão ainda. Importe a fatura do Nubank em Cartões.</p>
              ) : (
                <ul className="text-sm">
                  {bills.purchases.slice(0, 7).map((purchase) => (
                    <li key={purchase.id} className="grid grid-cols-[3.5rem_1fr_auto] items-center gap-3 border-t py-2 first:border-t-0 sm:grid-cols-[3.5rem_1fr_9rem_7rem]">
                      <span className="font-mono text-muted-foreground">{shortDate(purchase.date)}</span>
                      <span className="truncate">
                        {purchase.description}
                        {purchase.installments > 1 && <span className="ml-2 font-mono text-xs text-muted-foreground">em {purchase.installments}x</span>}
                      </span>
                      <span className="hidden truncate text-muted-foreground sm:block">{PURCHASE_CATEGORIES[purchase.category ?? 'other']}</span>
                      <span className="text-right tabular-nums">{formatMoney(purchase.amount)}</span>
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
                  {dueSoon.slice(0, 7).map((row) => (
                    <DueRow key={`${row.bill.id}-${row.month}`} row={row} now={now} />
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </PageBody>
    </>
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

function StatementPanel({ loading, statements }: { loading: boolean; statements: MonthRow[] }) {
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
          <a href="#/expenses/cards" className="text-primary underline-offset-4 hover:underline">
            Cadastrar um cartão
          </a>
        </CardContent>
      </Card>
    )
  }

  const card = main.bill.card
  const limitShare = card?.limit ? Math.min(100, Math.round((main.amount / card.limit) * 100)) : null
  const slices = statementSlices(main)

  return (
    <Card>
      <CardHeader>
        <CardTitle>{cardLabel(main.bill) || main.bill.name}</CardTitle>
        <CardAction>
          <span className="font-mono text-xs text-muted-foreground">{inDays(main.dueDate)}</span>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div>
          <p className="text-3xl font-semibold tabular-nums">{formatMoney(main.amount)}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Fatura de {formatMonth(main.month)} · vence {shortDate(main.dueDate)}
            {main.estimated && ' · estimada'}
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
          <a key={row.bill.id} href="#/expenses/cards" className="flex items-center justify-between border-t pt-3 text-sm hover:text-primary">
            <span>
              {row.bill.name} <span className="font-mono text-xs text-muted-foreground">· vence {shortDate(row.dueDate)}</span>
            </span>
            <span className="tabular-nums">{formatMoney(row.amount)}</span>
          </a>
        ))}
      </CardContent>
    </Card>
  )
}

/** The statement split by purchase category: the top four, then everything else. */
function statementSlices(row: MonthRow): { label: string; amount: number }[] {
  const totals = new Map<string, number>()
  const add = (label: string, amount: number) => totals.set(label, (totals.get(label) ?? 0) + amount)
  for (const p of row.purchases) add(PURCHASE_CATEGORIES[p.purchase.category ?? 'other'], p.amount)
  for (const c of row.charges) add('Assinaturas', c.subscription.amount)
  const sorted = [...totals].map(([label, amount]) => ({ label, amount })).sort((a, b) => b.amount - a.amount)
  const top = sorted.slice(0, 4)
  const rest = row.amount - top.reduce((s, x) => s + x.amount, 0)
  // Smaller categories plus whatever the statement has beyond its registered purchases
  if (rest > 0) top.push({ label: 'Outros', amount: rest })
  return top.filter((s) => s.amount > 0)
}

function DueRow({ row, now }: { row: MonthRow; now: string }) {
  const overdue = row.dueDate < now
  return (
    <li className="border-t first:border-t-0">
      <a href={billHref(row.bill)} className="grid grid-cols-[3rem_1fr_auto] items-center gap-3 py-2 hover:text-primary">
        <span className={cn('font-mono', overdue ? 'text-destructive' : 'text-muted-foreground')}>{shortDate(row.dueDate)}</span>
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate">{row.bill.name}</span>
          {overdue && <Badge variant="destructive">atrasada</Badge>}
          {row.estimated && !overdue && <span className="text-xs text-muted-foreground">estimado</span>}
        </span>
        <span className="tabular-nums">{formatMoney(row.amount)}</span>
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

