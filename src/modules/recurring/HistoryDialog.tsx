import { Bar, BarChart, CartesianGrid, XAxis } from 'recharts'
import { Button } from '@/components/ui/button'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { categoryLabel } from '@/domain/categories'
import { formatDate, formatMoney, formatMonth } from '@/lib/format'
import { scheduleLabel, type Recurring } from './types'

const chartConfig = {
  value: { label: 'Valor', color: 'var(--primary)' },
} satisfies ChartConfig

/** One past occurrence and what was entered for it (null when nothing was). */
export interface HistoryPoint {
  date: string
  amount: number | null
}

interface HistoryDialogProps {
  item: Recurring | null
  history: HistoryPoint[]
  /** Where it goes through, for the subtitle */
  accountName?: string
  onClose: () => void
  onEdit: (item: Recurring) => void
  onEnd: (item: Recurring) => void
}

export function HistoryDialog({ item, history, accountName, onClose, onEdit, onEnd }: HistoryDialogProps) {
  const entered = history.filter((p): p is { date: string; amount: number } => p.amount !== null)
  const average = entered.length ? Math.round(entered.reduce((s, p) => s + p.amount, 0) / entered.length) : 0
  const highest = entered.reduce<{ date: string; amount: number } | undefined>((max, p) => (!max || p.amount > max.amount ? p : max), undefined)
  const data = history.map((p) => ({ date: p.date, value: p.amount === null ? null : p.amount / 100 }))

  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        {item && (
          <div className="flex flex-col gap-6">
            <DialogHeader>
              <DialogDescription>{[categoryLabel(item.category), accountName, scheduleLabel(item)].filter(Boolean).join(' · ')}</DialogDescription>
              <DialogTitle>{item.name}</DialogTitle>
            </DialogHeader>

            <dl className="grid grid-cols-3 gap-4 text-sm">
              <Stat label={`Média (últimas ${history.length})`} value={entered.length ? formatMoney(average) : '—'} />
              <Stat label="Maior valor" value={highest ? formatMoney(highest.amount) : '—'} detail={highest ? formatMonth(highest.date.slice(0, 7), true) : undefined} />
              <Stat label={item.variable ? 'Estimativa' : 'Valor'} value={formatMoney(item.amount)} />
            </dl>

            {entered.length === 0 ? (
              <p className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
                {item.kind === 'income' ? 'Marque os recebimentos para ver o histórico aqui.' : 'Marque os pagamentos para ver o histórico aqui.'}
              </p>
            ) : (
              <ChartContainer config={chartConfig} className="aspect-auto h-[200px] w-full">
                <BarChart data={data}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} interval={0} tickFormatter={(value: string) => formatMonth(value.slice(0, 7), true)} />
                  <ChartTooltip
                    cursor={false}
                    content={
                      <ChartTooltipContent
                        labelFormatter={(_, payload) => {
                          const date = payload?.[0]?.payload?.date as string | undefined
                          return date ? formatDate(date) : ''
                        }}
                        formatter={(value) => (
                          <div className="flex w-full items-center justify-between gap-4">
                            <span className="text-muted-foreground">Valor</span>
                            <span className="font-mono font-medium tabular-nums">{formatMoney(Math.round(Number(value) * 100))}</span>
                          </div>
                        )}
                      />
                    }
                  />
                  <Bar dataKey="value" fill="var(--color-value)" radius={4} />
                </BarChart>
              </ChartContainer>
            )}

            {item.notes && <p className="whitespace-pre-line text-sm text-muted-foreground">{item.notes}</p>}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-xs text-muted-foreground">
              <span>
                Desde {formatDate(item.startDate)}
                {item.endDate && ` até ${formatDate(item.endDate)}`}
              </span>
              <div className="flex gap-2">
                {!item.endDate && (
                  <Button variant="ghost" size="sm" onClick={() => onEnd(item)}>
                    Encerrar
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => onEdit(item)}>
                  Editar
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function Stat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-semibold tabular-nums">
        {value}
        {detail && <span className="ml-1 text-xs font-normal text-muted-foreground">{detail}</span>}
      </dd>
    </div>
  )
}
