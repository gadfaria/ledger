import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDate, formatMoney } from '@/lib/format'
import { monthEntries, type Source } from './month-entries'
import type { Subscription } from './subscription-types'
import type { Bill, CardPurchase } from './types'
import type { MonthRow } from './useBills'

export function MonthSummary({
  loading,
  monthRows,
  bills,
  purchases,
  subscriptions,
  month,
}: {
  loading: boolean
  /** Every bill and card statement of a month */
  monthRows: (month: string) => MonthRow[]
  bills: Bill[]
  purchases: CardPurchase[]
  /** Every subscription, cancelled ones included */
  subscriptions: Subscription[]
  month: string
}) {
  const entries = monthEntries(monthRows, bills, purchases, subscriptions, month)
  const sum = (source?: Source) => entries.filter((e) => !source || e.source === source).reduce((s, e) => s + e.amount, 0)
  const total = sum()

  const byCategory = new Map<string, number>()
  for (const entry of entries) byCategory.set(entry.category, (byCategory.get(entry.category) ?? 0) + entry.amount)
  const categories = [...byCategory].filter(([, amount]) => amount > 0).sort((a, b) => b[1] - a[1])
  const max = categories[0]?.[1] ?? 0

  const sources: { label: string; amount: number; detail: string }[] = [
    { label: 'Contas', amount: sum('bills'), detail: 'Luz, água, aluguel…' },
    { label: 'Cartões', amount: sum('cards'), detail: 'Compras feitas no mês' },
    { label: 'Assinaturas fora do cartão', amount: sum('subscriptions'), detail: 'Pix, débito, boleto…' },
  ]

  return (
    <div className="flex flex-col gap-4 px-4 lg:px-6">
      <div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2 @5xl/main:grid-cols-4">
        <Card className="@container/card bg-gradient-to-t from-primary/5 to-card shadow-xs dark:bg-card">
          <CardHeader>
            <CardDescription>Total do mês</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
              {loading ? <Skeleton className="h-9 w-32" /> : formatMoney(total)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">Contas, cartões e assinaturas</CardContent>
        </Card>
        {sources.map((source) => (
          <Card key={source.label} className="@container/card">
            <CardHeader>
              <CardDescription>{source.label}</CardDescription>
              <CardTitle className="text-2xl font-semibold tabular-nums">
                {loading ? <Skeleton className="h-8 w-28" /> : formatMoney(source.amount)}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              {!loading && total > 0 ? `${Math.round((source.amount / total) * 100)}% · ` : ''}
              {source.detail}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 @5xl/main:grid-cols-3">
        <Card className="@5xl/main:col-span-1">
          <CardHeader>
            <CardTitle>Por categoria</CardTitle>
            <CardDescription>Contas e compras juntas</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-40 w-full" />
            ) : categories.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum gasto neste mês.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {categories.map(([category, amount]) => (
                  <li key={category} className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="truncate">{category}</span>
                      <span className="shrink-0 font-medium tabular-nums">
                        {formatMoney(amount)}
                        <span className="ml-1.5 text-xs font-normal text-muted-foreground">{Math.round((amount / total) * 100)}%</span>
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${(amount / max) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <div className="overflow-hidden rounded-lg border @5xl/main:col-span-2">
          <Table>
            <TableHeader className="bg-muted">
              <TableRow>
                <TableHead className="pl-4">Data</TableHead>
                <TableHead>Descrição</TableHead>
                <TableHead className="hidden sm:table-cell">Categoria</TableHead>
                <TableHead className="hidden sm:table-cell">Onde</TableHead>
                <TableHead className="pr-4 text-right">Valor</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                [0, 1, 2].map((i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={5} className="px-4">
                      <Skeleton className="h-5 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : entries.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-32 text-center text-muted-foreground">
                    Nenhum gasto neste mês.
                  </TableCell>
                </TableRow>
              ) : (
                entries.map((entry) => (
                  <TableRow key={entry.key}>
                    <TableCell className="pl-4 tabular-nums">{formatDate(entry.date, { day: '2-digit', month: '2-digit' })}</TableCell>
                    <TableCell className="max-w-36 sm:max-w-64">
                      <div className="flex flex-col">
                        <span className="truncate font-medium">{entry.description}</span>
                        <span className="truncate text-xs text-muted-foreground sm:hidden">
                          {entry.category} · {entry.origin}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">{entry.category}</TableCell>
                    <TableCell className="hidden max-w-40 truncate sm:table-cell">{entry.origin}</TableCell>
                    <TableCell className="pr-4 text-right">
                      <div className="flex flex-col items-end">
                        <span className={`tabular-nums ${entry.estimated ? 'text-muted-foreground' : ''}`}>{formatMoney(entry.amount)}</span>
                        {entry.note && <span className="text-xs text-muted-foreground tabular-nums">{entry.note}</span>}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
            {!loading && entries.length > 0 && (
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={2} className="pl-4 sm:hidden">
                    Total
                  </TableCell>
                  <TableCell colSpan={4} className="hidden pl-4 sm:table-cell">
                    Total
                  </TableCell>
                  <TableCell className="pr-4 text-right tabular-nums">{formatMoney(total)}</TableCell>
                </TableRow>
              </TableFooter>
            )}
          </Table>
        </div>
      </div>
    </div>
  )
}
