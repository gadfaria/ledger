import { useMemo, useState } from 'react'
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, EllipsisVerticalIcon, ExternalLinkIcon, PaperclipIcon, PlusIcon } from 'lucide-react'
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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { categoryLabel, type CategoryId } from '@/domain/categories'
import { currentMonth, formatDate, formatMoney, formatMonth, shiftMonth, today } from '@/lib/format'
import { useValuesHidden } from '@/lib/privacy'
import { cn } from '@/lib/utils'
import { accountName } from '@/modules/finance/types'
import { useFinance } from '@/modules/finance/useFinance'
import { useTransactions } from '@/modules/transactions/useTransactions'
import { HistoryDialog } from './HistoryDialog'
import { OccurrenceDialog } from './OccurrenceDialog'
import { RecurringFormDialog } from './RecurringFormDialog'
import { settlement } from './settle'
import {
  FREQUENCIES,
  linkKey,
  monthlyAmount,
  nextOccurrence,
  occurrencesIn,
  occurrencesUpTo,
  scheduleLabel,
  settledBy,
  statusLabel,
  type Occurrence,
  unpaidFor,
  type OccurrenceStatus,
  type Recurring,
} from './types'
import { useRecurring } from './useRecurring'

type Filter = 'all' | 'bills' | 'card' | 'income'
type Confirm = { kind: 'end' | 'delete'; item: Recurring }

const FILTERS: { value: Filter; label: string; matches: (o: Occurrence) => boolean }[] = [
  { value: 'all', label: 'Tudo', matches: () => true },
  { value: 'bills', label: 'Contas', matches: (o) => o.item.kind === 'expense' && o.status !== 'onCard' },
  { value: 'card', label: 'No cartão', matches: (o) => o.status === 'onCard' },
  { value: 'income', label: 'Entradas', matches: (o) => o.item.kind === 'income' },
]

const isOpen = (o: Occurrence) => o.status === 'pending' || o.status === 'overdue'

/** Recorrentes: bills, subscriptions and income that repeat, with each month's occurrences to settle. */
export function RecurringScreen() {
  useValuesHidden()
  const finance = useFinance()
  const tx = useTransactions()
  const recurring = useRecurring()
  const loading = finance.loading || tx.loading || recurring.loading
  const now = today()

  const [month, setMonth] = useState(currentMonth())
  const [filter, setFilter] = useState<Filter>('all')
  const [showEnded, setShowEnded] = useState(false)
  const [form, setForm] = useState<{ item?: Recurring } | null>(null)
  const [entering, setEntering] = useState<{ occurrence: Occurrence; markDone: boolean } | null>(null)
  const [historyItem, setHistoryItem] = useState<Recurring | null>(null)
  const [confirm, setConfirm] = useState<Confirm | null>(null)

  const accounts = useMemo(() => [...finance.cards, ...finance.accounts], [finance.cards, finance.accounts])
  const names = new Map(accounts.map((a) => [a.id, accountName(a)]))
  const cardIds = useMemo(() => new Set(finance.cards.map((c) => c.id)), [finance.cards])
  const occurrences = useMemo(() => occurrencesIn(month, recurring.all, tx.transactions, cardIds, now), [month, recurring.all, tx.transactions, cardIds, now])
  const shown = occurrences.filter(FILTERS.find((f) => f.value === filter)!.matches)

  // What is due from today on, whatever month is shown
  const upcoming = useMemo(
    () =>
      [currentMonth(), shiftMonth(currentMonth(), 1)]
        .flatMap((m) => occurrencesIn(m, recurring.active, tx.transactions, cardIds, now))
        .filter((o) => o.item.kind === 'expense' && o.status === 'pending'),
    [recurring.active, tx.transactions, cardIds, now],
  )
  const next = upcoming[0]
  const expenses = recurring.active.filter((r) => r.kind === 'expense')
  const fixedCost = expenses.reduce((sum, r) => sum + monthlyAmount(r), 0)
  const fixedIncome = recurring.active.filter((r) => r.kind === 'income').reduce((sum, r) => sum + monthlyAmount(r), 0)
  const toPay = occurrences.filter((o) => o.item.kind === 'expense' && isOpen(o))
  const overdue = toPay.filter((o) => o.status === 'overdue').length

  // What ending or deleting the confirmed item also removes; ending keeps what is due up to today
  const unpaid = confirm ? unpaidFor(tx.transactions, confirm.item.id, confirm.kind === 'end' ? now : '') : []

  const byCategory = new Map<CategoryId, number>()
  for (const r of expenses) byCategory.set(r.category, (byCategory.get(r.category) ?? 0) + monthlyAmount(r))
  const categories = [...byCategory].sort((a, b) => b[1] - a[1])
  const maxCategory = categories[0]?.[1] ?? 0

  async function submitOccurrence(occurrence: Occurrence, values: Parameters<typeof settlement>[1], newFiles: File[], removed: Parameters<typeof tx.saveTransaction>[3]) {
    return tx.saveTransaction(settlement(occurrence, values, accounts), occurrence.transaction, newFiles, removed)
  }

  function history(item: Recurring) {
    const settled = settledBy(tx.transactions)
    const count = item.frequency === 'monthly' ? 12 : 6
    return occurrencesUpTo(item, month, count).map((date) => ({ date, amount: settled.get(linkKey(item.id, date))?.amount ?? null }))
  }

  const menu = (item: Recurring) => ({
    onEdit: () => setForm({ item }),
    onHistory: () => setHistoryItem(item),
    onEnd: () => setConfirm({ kind: 'end', item }),
    onReactivate: () => recurring.reactivateRecurring(item),
    onDelete: () => setConfirm({ kind: 'delete', item }),
  })

  return (
    <>
      <SiteHeader title="Recorrentes">
        <Button size="sm" onClick={() => setForm({})} disabled={loading}>
          <PlusIcon />
          <span className="hidden sm:inline">Nova recorrente</span>
          <span className="sm:hidden">Nova</span>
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

        <StatStrip className="grid-cols-2 lg:grid-cols-4">
          <Stat label="Custo fixo" value={formatMoney(Math.round(fixedCost))} detail={`${expenses.length} ${expenses.length === 1 ? 'saída' : 'saídas'} · média por mês`} loading={loading} />
          <Stat label="Entradas fixas" value={formatMoney(Math.round(fixedIncome))} detail="média por mês" loading={loading} tone="up" />
          <Stat
            label="A pagar no mês"
            value={formatMoney(toPay.reduce((sum, o) => sum + o.amount, 0))}
            detail={overdue ? `${overdue} ${overdue === 1 ? 'atrasada' : 'atrasadas'}` : toPay.length ? `${toPay.length} em aberto` : 'Nada em aberto'}
            loading={loading}
            tone={overdue ? 'down' : undefined}
          />
          <Stat
            label="Próximo vencimento"
            value={next ? formatDate(next.date, { day: 'numeric', month: 'short' }) : '—'}
            detail={next ? `${next.item.name} · ${formatMoney(next.amount)}` : 'Nada a vencer'}
            loading={loading}
          />
        </StatStrip>

        {/* The filters sit above the grid, so the list and the side card start on the same line */}
        <div className="flex flex-col gap-3 px-4 lg:px-6">
          <ToggleGroup type="single" variant="outline" size="sm" value={filter} onValueChange={(v) => v && setFilter(v as Filter)} aria-label="Mostrar">
            {FILTERS.map((f) => (
              <ToggleGroupItem key={f.value} value={f.value} className="px-3">
                {f.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <div className="grid gap-4 @5xl/main:grid-cols-[1fr_20rem]">
            <div className="min-w-0">
              {loading ? (
                <Skeleton className="h-80 w-full" />
              ) : shown.length === 0 ? (
                <Card>
                  <CardContent className="py-10 text-center text-sm text-muted-foreground">
                    {recurring.all.length === 0 ? 'Nada recorrente ainda. Adicione aluguel, luz, assinaturas, salário…' : 'Nada neste mês.'}
                  </CardContent>
                </Card>
              ) : (
                <ul className="overflow-hidden rounded-xl border bg-card">
                  {shown.map((o) => (
                    <OccurrenceRow
                      key={linkKey(o.item.id, o.date)}
                      occurrence={o}
                      origin={names.get(o.transaction?.accountId ?? o.item.accountId)}
                      onSettle={() => setEntering({ occurrence: o, markDone: true })}
                      onEnter={() => setEntering({ occurrence: o, markDone: false })}
                      onUndo={() => o.transaction && tx.updateTransaction(o.transaction, { pending: true, date: o.date })}
                      onClear={() => o.transaction && tx.deleteTransaction(o.transaction)}
                      {...menu(o.item)}
                    />
                  ))}
                </ul>
              )}
            </div>

            <Card className="self-start">
              <CardHeader>
                <CardTitle>Custo fixo por categoria</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {loading ? (
                  <Skeleton className="h-48 w-full" />
                ) : categories.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhuma saída recorrente.</p>
                ) : (
                  categories.map(([category, amount]) => (
                    <div key={category} className="flex flex-col gap-1.5 text-sm">
                      <span className="flex justify-between gap-2">
                        <span className="truncate">{categoryLabel(category)}</span>
                        <span className="tabular-nums text-muted-foreground">{formatMoney(Math.round(amount))}</span>
                      </span>
                      <span className="h-1.5 rounded-full bg-accent">
                        <span className="block h-1.5 rounded-full bg-primary" style={{ width: `${Math.max(2, (amount / maxCategory) * 100)}%` }} />
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        <section className="flex flex-col gap-3 px-4 lg:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-medium">Todas as recorrentes</h2>
            <ToggleGroup type="single" variant="outline" size="sm" value={showEnded ? 'ended' : 'active'} onValueChange={(v) => v && setShowEnded(v === 'ended')}>
              <ToggleGroupItem value="active" className="px-3">
                Ativas {recurring.active.length}
              </ToggleGroupItem>
              <ToggleGroupItem value="ended" className="px-3">
                Encerradas {recurring.ended.length}
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
          {loading ? (
            <Skeleton className="h-48 w-full" />
          ) : (showEnded ? recurring.ended : recurring.active).length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center text-sm text-muted-foreground">{showEnded ? 'Nada encerrado.' : 'Nenhuma recorrente ativa.'}</CardContent>
            </Card>
          ) : (
            <ul className="overflow-hidden rounded-xl border bg-card">
              {(showEnded ? recurring.ended : recurring.active).map((item) => (
                <ItemRow key={item.id} item={item} origin={names.get(item.accountId)} now={now} {...menu(item)} />
              ))}
            </ul>
          )}
        </section>
      </PageBody>

      <RecurringFormDialog
        open={form !== null}
        onOpenChange={(open) => !open && setForm(null)}
        item={form?.item}
        accounts={accounts}
        onSubmit={(input) => recurring.saveRecurring(input, form?.item)}
      />
      <OccurrenceDialog
        occurrence={entering?.occurrence ?? null}
        markDone={entering?.markDone ?? false}
        onClose={() => setEntering(null)}
        onSubmit={submitOccurrence}
      />
      <HistoryDialog
        item={historyItem}
        history={historyItem ? history(historyItem) : []}
        accountName={historyItem ? names.get(historyItem.accountId) : undefined}
        onClose={() => setHistoryItem(null)}
        onEdit={(item) => {
          setHistoryItem(null)
          setForm({ item })
        }}
        onEnd={(item) => setConfirm({ kind: 'end', item })}
      />
      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.kind === 'end' ? `Encerrar ${confirm.item.name}?` : `Excluir ${confirm?.item.name ?? ''}?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === 'end'
                ? 'Deixa de aparecer depois de hoje, e dá para reativar depois. O que já foi pago ou recebido continua em Lançamentos.'
                : 'Ela some de Recorrentes. O que já foi pago ou recebido continua em Lançamentos.'}
              {unpaid.length > 0 &&
                ` ${unpaid.length === 1 ? 'O valor lançado e ainda não pago' : `Os ${unpaid.length} valores lançados e ainda não pagos`}${confirm?.kind === 'end' ? ' para depois de hoje' : ''} também ${unpaid.length === 1 ? 'é apagado' : 'são apagados'}.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              variant={confirm?.kind === 'delete' ? 'destructive' : 'default'}
              onClick={async () => {
                if (!confirm) return
                const ok = confirm.kind === 'end' ? await recurring.endRecurring(confirm.item) : await recurring.deleteRecurring(confirm.item)
                if (ok) {
                  setHistoryItem(null)
                  // Not money that moved: without the item (or past its end) nothing could mark it paid
                  await tx.deleteTransactions(unpaid)
                }
                setConfirm(null)
              }}
            >
              {confirm?.kind === 'end' ? 'Encerrar' : 'Excluir'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

interface MenuActions {
  onEdit: () => void
  onHistory: () => void
  onEnd: () => void
  onReactivate: () => void
  onDelete: () => void
}

function OccurrenceRow({
  occurrence,
  origin,
  onSettle,
  onEnter,
  onUndo,
  onClear,
  ...actions
}: MenuActions & {
  occurrence: Occurrence
  origin?: string
  onSettle: () => void
  onEnter: () => void
  onUndo: () => void
  onClear: () => void
}) {
  const { item, transaction, status } = occurrence
  const income = item.kind === 'income'
  const paidOn = status === 'done' && transaction ? `${income ? 'recebida' : 'paga'} ${formatDate(transaction.date, { day: '2-digit', month: '2-digit' })}` : null

  return (
    <li className="flex items-center gap-2 border-b pr-2 last:border-b-0">
      <button type="button" onClick={actions.onHistory} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-4 text-left text-sm hover:bg-accent/30">
        <DateTile date={occurrence.date} overdue={status === 'overdue'} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate font-medium">{item.name}</span>
          <span className="truncate text-xs text-muted-foreground">
            {[categoryLabel(item.category), origin, item.frequency !== 'monthly' && FREQUENCIES[item.frequency].label.toLowerCase()].filter(Boolean).join(' · ')}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <span className={cn('tabular-nums', income && 'text-primary', occurrence.estimated ? 'text-muted-foreground' : 'font-medium')}>
            {income ? '+' : ''}
            {formatMoney(occurrence.amount)}
          </span>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            {transaction?.attachments?.length ? <PaperclipIcon className="size-3" /> : null}
            {occurrence.estimated ? 'estimado' : paidOn}
          </span>
        </span>
      </button>
      <span className="hidden w-24 justify-end sm:flex">
        <StatusBadge status={status} income={income} />
      </span>
      {isOpen(occurrence) ? (
        <Button variant="outline" size="sm" onClick={onSettle} aria-label={`${income ? 'Receber' : 'Pagar'} ${item.name}`}>
          <CheckIcon />
          {/* Icon only on phones, so the name keeps its room */}
          <span className="hidden sm:inline">{income ? 'Receber' : 'Pagar'}</span>
        </Button>
      ) : (
        <span className="hidden w-[5.25rem] sm:block" />
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-8 text-muted-foreground">
            <EllipsisVerticalIcon />
            <span className="sr-only">Ações</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onSelect={onEnter}>{transaction ? 'Editar valor lançado' : 'Informar valor'}</DropdownMenuItem>
          {status === 'done' && <DropdownMenuItem onSelect={onUndo}>{income ? 'Desfazer recebimento' : 'Desfazer pagamento'}</DropdownMenuItem>}
          {transaction && <DropdownMenuItem onSelect={onClear}>Apagar valor lançado</DropdownMenuItem>}
          <DropdownMenuSeparator />
          <ItemMenuItems item={item} {...actions} />
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}

function ItemRow({ item, origin, now, ...actions }: MenuActions & { item: Recurring; origin?: string; now: string }) {
  const next = nextOccurrence(item, now)
  const income = item.kind === 'income'
  return (
    <li className="flex items-center gap-2 border-b pr-2 last:border-b-0">
      <button type="button" onClick={actions.onHistory} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-4 text-left text-sm hover:bg-accent/30">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate font-medium">{item.name}</span>
          <span className="truncate text-xs text-muted-foreground">{[categoryLabel(item.category), origin, scheduleLabel(item)].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <span className={cn('tabular-nums', income && 'text-primary', item.variable ? 'text-muted-foreground' : 'font-medium')}>
            {income ? '+' : ''}
            {formatMoney(item.amount)}
            {item.variable && <span className="ml-1 text-xs">est.</span>}
          </span>
          <span className="text-xs text-muted-foreground">
            {item.endDate
              ? `encerrada ${formatDate(item.endDate, { day: '2-digit', month: '2-digit', year: '2-digit' })}`
              : next && `próxima ${formatDate(next, { day: '2-digit', month: '2-digit' })}`}
          </span>
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-8 text-muted-foreground">
            <EllipsisVerticalIcon />
            <span className="sr-only">Ações</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <ItemMenuItems item={item} {...actions} />
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}

function ItemMenuItems({ item, onEdit, onHistory, onEnd, onReactivate, onDelete }: MenuActions & { item: Recurring }) {
  return (
    <>
      <DropdownMenuItem onSelect={onHistory}>Ver histórico</DropdownMenuItem>
      <DropdownMenuItem onSelect={onEdit}>Editar</DropdownMenuItem>
      {item.url && (
        <DropdownMenuItem asChild>
          <a href={item.url} target="_blank" rel="noreferrer">
            {item.kind === 'income' ? 'Abrir link' : 'Gerenciar ou cancelar'}
            <ExternalLinkIcon className="ml-auto" />
          </a>
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      {item.endDate ? <DropdownMenuItem onSelect={onReactivate}>Reativar</DropdownMenuItem> : <DropdownMenuItem onSelect={onEnd}>Encerrar</DropdownMenuItem>}
      <DropdownMenuItem variant="destructive" onSelect={onDelete}>
        Excluir
      </DropdownMenuItem>
    </>
  )
}

function StatusBadge({ status, income }: { status: OccurrenceStatus; income: boolean }) {
  const label = statusLabel(status, income ? 'income' : 'expense')
  if (status === 'overdue') return <Badge variant="destructive">{label}</Badge>
  if (status === 'pending') return <Badge variant="secondary">{label}</Badge>
  return (
    <Badge variant="outline" className="text-muted-foreground">
      {status === 'done' && <CheckIcon />}
      {label}
    </Badge>
  )
}

function DateTile({ date, overdue }: { date: string; overdue: boolean }) {
  return (
    <span className={cn('flex w-11 shrink-0 flex-col items-center rounded-md border py-1 leading-none', overdue && 'border-destructive/50 text-destructive')}>
      <span className="text-base font-semibold tabular-nums">{date.slice(8, 10)}</span>
      <span className="text-[10px] text-muted-foreground uppercase">{formatDate(date, { weekday: 'short' }).replace('.', '')}</span>
    </span>
  )
}
