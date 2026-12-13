import { useState } from 'react'
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, CreditCardIcon, EllipsisVerticalIcon, FileUpIcon, PlusIcon } from 'lucide-react'
import { toast } from 'sonner'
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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { categoryLabel } from '@/domain/categories'
import { formatDate, formatMoney, formatMonth, shiftMonth, today } from '@/lib/format'
import { navigate } from '@/lib/navigate'
import { cn } from '@/lib/utils'
import type { ModuleScreenProps } from '..'
import { cardLabel, type Account } from '@/modules/finance/types'
import { useFinance } from '@/modules/finance/useFinance'
import { FREQUENCIES, monthlyAmount, RECURRING_HREF, type Recurring } from '@/modules/recurring/types'
import { useRecurring } from '@/modules/recurring/useRecurring'
import { TransactionFormDialog } from '@/modules/transactions/TransactionFormDialog'
import type { Transaction } from '@/modules/transactions/types'
import { useTransactions } from '@/modules/transactions/useTransactions'
import { CardFormDialog } from './CardFormDialog'
import { ImportStatementDialog } from './ImportStatementDialog'
import { StatementDialog } from './StatementDialog'
import { buildStatement, firstStatementMonth, STATEMENT_STATUS_LABELS, type StatementStatus, type StatementView } from './statements'

const shortDate = (iso: string) => formatDate(iso, { day: '2-digit', month: '2-digit' })

/** Cartões: every card's open statement (#/cards), or one card's statements (#/cards/<id>). */
export function CardsScreen({ path }: ModuleScreenProps) {
  const finance = useFinance()
  const tx = useTransactions()
  const recurring = useRecurring()
  const loading = finance.loading || tx.loading || recurring.loading
  const now = today()
  const selected = path[0] ? finance.cards.find((c) => c.id === path[0]) : undefined

  const [cardDialog, setCardDialog] = useState<{ card?: Account } | null>(null)
  const [deletingCard, setDeletingCard] = useState<Account | null>(null)
  const [txDialog, setTxDialog] = useState<{ group?: Transaction[]; accountId?: string } | null>(null)
  const [deletingTx, setDeletingTx] = useState<Transaction | null>(null)
  const [statementDialog, setStatementDialog] = useState<{ statement: StatementView; markPaid: boolean } | null>(null)
  const [importDialog, setImportDialog] = useState<{ cardId?: string } | null>(null)
  /** Set after an import, so the card opens on that statement */
  const [jumpTo, setJumpTo] = useState<{ cardId: string; month: string } | null>(null)

  const chargedToDeleting = deletingCard ? recurring.all.filter((r) => r.accountId === deletingCard.id) : []
  const statementOf = (card: Account, month: string) => buildStatement(card, month, tx.transactions, tx.statements, recurring.all, now)
  const openMonth = (card: Account) => firstStatementMonth(card.card ?? { dueDay: 1, closingDay: 0 }, now)

  const actions: CardActions = {
    onPay: (statement) => setStatementDialog({ statement, markPaid: true }),
    onEnterTotal: (statement) => setStatementDialog({ statement, markPaid: false }),
    onUndo: (s) => void tx.saveStatement(s.card.id, s.month, { amount: s.record?.amount ?? 0, paidAt: '', notes: s.record?.notes ?? '' }, { payment: null }),
    onAdd: (card) => setTxDialog({ accountId: card.id }),
    onImport: (card) => setImportDialog({ cardId: card.id }),
    onEdit: (card) => setCardDialog({ card }),
  }

  return (
    <>
      {selected ? (
        <SiteHeader title={[{ label: 'Cartões', href: '#/cards' }, { label: selected.name || cardLabel(selected) }]}>
          <Button size="sm" variant="outline" onClick={() => setImportDialog({ cardId: selected.id })} aria-label="Importar fatura">
            <FileUpIcon />
            <span className="hidden sm:inline">Importar</span>
          </Button>
          <Button size="sm" onClick={() => setTxDialog({ accountId: selected.id })}>
            <PlusIcon />
            <span className="hidden sm:inline">Nova compra</span>
            <span className="sm:hidden">Nova</span>
          </Button>
        </SiteHeader>
      ) : (
        <SiteHeader title="Cartões">
          {finance.cards.length > 0 && (
            <Button size="sm" variant="outline" onClick={() => setImportDialog({})} disabled={loading} aria-label="Importar fatura">
              <FileUpIcon />
              <span className="hidden sm:inline">Importar fatura</span>
            </Button>
          )}
          <Button size="sm" onClick={() => setCardDialog({})} disabled={loading}>
            <PlusIcon />
            <span className="hidden sm:inline">Novo cartão</span>
            <span className="sm:hidden">Novo</span>
          </Button>
        </SiteHeader>
      )}

      <PageBody>
        {loading ? (
          <div className="grid grid-cols-1 gap-4 px-4 lg:px-6 @3xl/main:grid-cols-2">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : selected ? (
          <CardDetail
            key={`${selected.id}-${jumpTo?.month ?? ''}`}
            card={selected}
            initialMonth={jumpTo?.cardId === selected.id ? jumpTo.month : openMonth(selected)}
            openMonth={openMonth(selected)}
            statementOf={statementOf}
            onEditTransaction={(t) => setTxDialog({ group: tx.groupOf(t) })}
            {...actions}
          />
        ) : finance.cards.length === 0 ? (
          <EmptyCards onAdd={() => setCardDialog({})} />
        ) : (
          <div className="grid grid-cols-1 gap-4 px-4 lg:px-6 @3xl/main:grid-cols-2">
            {finance.cards.map((card) => {
              const open = statementOf(card, openMonth(card))
              const unpaid = [3, 2, 1].map((k) => statementOf(card, shiftMonth(open.month, -k))).filter((s) => s.status !== 'paid' && s.amount > 0)
              const charged = recurring.active.filter((r) => r.accountId === card.id && r.kind === 'expense')
              return <CardTile key={card.id} open={open} unpaid={unpaid} recurring={charged} {...actions} />
            })}
          </div>
        )}
      </PageBody>

      <CardFormDialog
        open={cardDialog !== null && deletingCard === null}
        onOpenChange={(open) => !open && setCardDialog(null)}
        card={cardDialog?.card}
        onSubmit={(input) => finance.saveCard(input, cardDialog?.card)}
        onDelete={setDeletingCard}
      />
      <TransactionFormDialog
        open={txDialog !== null && deletingTx === null}
        onOpenChange={(open) => !open && setTxDialog(null)}
        accounts={[...finance.cards, ...finance.accounts]}
        defaultAccountId={txDialog?.accountId}
        group={txDialog?.group}
        isStatementPaid={tx.isStatementPaid}
        onSubmit={(input) => tx.savePurchase(input, txDialog?.group?.[0])}
        onDelete={setDeletingTx}
      />
      <StatementDialog
        statement={statementDialog?.statement ?? null}
        markPaid={statementDialog?.markPaid ?? false}
        accounts={finance.accounts}
        onClose={() => setStatementDialog(null)}
        onSubmit={(s, input, options) => tx.saveStatement(s.card.id, s.month, input, options)}
      />
      <ImportStatementDialog
        open={importDialog !== null}
        onOpenChange={(open) => !open && setImportDialog(null)}
        cards={finance.cards}
        cardId={importDialog?.cardId}
        transactions={tx.transactions}
        recurring={recurring.all}
        onImport={async (card, month, inputs, amount) => {
          const ok = await tx.importStatement(card.id, month, inputs, amount)
          if (ok) {
            toast.success(inputs.length ? `${inputs.length} ${inputs.length === 1 ? 'lançamento importado' : 'lançamentos importados'}` : 'Fatura atualizada', {
              description: `${card.name} · fatura de ${formatMonth(month, true)}`,
            })
            setJumpTo({ cardId: card.id, month })
            navigate(`#/cards/${card.id}`)
          }
          return ok
        }}
      />
      <AlertDialog open={deletingCard !== null} onOpenChange={(open) => !open && setDeletingCard(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir cartão?</AlertDialogTitle>
            <AlertDialogDescription>
              {deletingCard?.name} e todas as compras e faturas dele serão removidos.
              {chargedToDeleting.length > 0 &&
                ` As recorrentes cobradas nele também: ${chargedToDeleting.map((r) => r.name).join(', ')}. Para manter alguma, mude o cartão dela em Recorrentes antes.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={async () => {
                // The card goes first: if a later write fails, its purchases or recurring items are left over, not lost with the card still there
                if (deletingCard && (await finance.deleteAccount(deletingCard))) {
                  setCardDialog(null)
                  navigate('#/cards')
                  await tx.deleteForAccount(deletingCard.id)
                  await recurring.deleteForAccount(deletingCard.id)
                }
                setDeletingCard(null)
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={deletingTx !== null} onOpenChange={(open) => !open && setDeletingTx(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir lançamento?</AlertDialogTitle>
            <AlertDialogDescription>
              {deletingTx?.installment ? `${deletingTx.description} e as ${deletingTx.installment.count} parcelas saem de todas as faturas.` : deletingTx?.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={async () => {
                if (deletingTx && (await tx.deleteTransaction(deletingTx))) setTxDialog(null)
                setDeletingTx(null)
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

interface CardActions {
  onPay: (statement: StatementView) => void
  onEnterTotal: (statement: StatementView) => void
  onUndo: (statement: StatementView) => void
  onAdd: (card: Account) => void
  onImport: (card: Account) => void
  onEdit: (card: Account) => void
}

function EmptyCards({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="px-4 lg:px-6">
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
          <CreditCardIcon className="size-6 text-muted-foreground" />
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">Nenhum cartão ainda</p>
            <p className="text-sm text-muted-foreground">Cadastre seus cartões para acompanhar cada fatura e importar o CSV do Nubank.</p>
          </div>
          <Button variant="outline" size="sm" onClick={onAdd}>
            <PlusIcon />
            Novo cartão
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}

function StatusBadge({ status }: { status: StatementStatus }) {
  if (status === 'paid')
    return (
      <Badge variant="outline" className="text-muted-foreground">
        <CheckIcon />
        {STATEMENT_STATUS_LABELS.paid}
      </Badge>
    )
  return <Badge variant={status === 'overdue' ? 'destructive' : status === 'closed' ? 'default' : 'secondary'}>{STATEMENT_STATUS_LABELS[status]}</Badge>
}

/** Share of the limit taken by statements not yet paid. */
function LimitBar({ card, used }: { card: Account; used: number }) {
  const limit = card.card?.limit ?? 0
  if (!limit) return null
  const share = Math.min(100, Math.round((used / limit) * 100))
  return (
    <div className="flex flex-col gap-1.5">
      <div className="h-2 rounded-full bg-accent" role="img" aria-label={`${share}% do limite em uso`}>
        <div className={cn('h-2 rounded-full', share >= 80 ? 'bg-destructive' : 'bg-primary')} style={{ width: `${share}%` }} />
      </div>
      <div className="flex justify-between font-mono text-xs text-muted-foreground">
        <span>{share}% do limite</span>
        <span className="tabular-nums">{formatMoney(limit)}</span>
      </div>
    </div>
  )
}

function CardMenu({ card, onAdd, onImport, onEdit }: Pick<CardActions, 'onAdd' | 'onImport' | 'onEdit'> & { card: Account }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-8 text-muted-foreground">
          <EllipsisVerticalIcon />
          <span className="sr-only">Ações</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onSelect={() => navigate(`#/cards/${card.id}`)}>Ver faturas</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onAdd(card)}>Nova compra</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onImport(card)}>Importar fatura (CSV)</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => onEdit(card)}>Editar cartão</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function CardTile({
  open,
  unpaid,
  recurring,
  onPay,
  ...menu
}: CardActions & { open: StatementView; unpaid: StatementView[]; recurring: Recurring[] }) {
  const { card } = open
  const monthly = recurring.reduce((sum, r) => sum + monthlyAmount(r), 0)
  const go = () => navigate(`#/cards/${card.id}`)

  return (
    <Card className="@container/card cursor-pointer transition-colors hover:bg-accent/30" onClick={go}>
      <CardHeader>
        <CardDescription className="flex items-center gap-1.5">
          <CreditCardIcon className="size-4" />
          {cardLabel(card) || 'Cartão de crédito'}
        </CardDescription>
        <CardTitle className="text-lg">{card.name}</CardTitle>
        <CardAction onClick={(e) => e.stopPropagation()}>
          <CardMenu card={card} {...menu} />
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {unpaid.map((s) => (
          <div key={s.month} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm" onClick={(e) => e.stopPropagation()}>
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-medium">
                Fatura de {formatMonth(s.month, true)} · <span className="tabular-nums">{formatMoney(s.amount)}</span>
              </span>
              <span className={cn('text-xs', s.status === 'overdue' ? 'text-destructive' : 'text-muted-foreground')}>
                {s.status === 'overdue' ? 'Venceu' : 'Fechada · vence'} {shortDate(s.dueDate)}
              </span>
            </div>
            <Button variant="outline" size="sm" onClick={() => onPay(s)}>
              <CheckIcon />
              Pagar
            </Button>
          </div>
        ))}
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">Fatura de {formatMonth(open.month, true)} · aberta</span>
          <span className="text-2xl font-semibold tabular-nums">{formatMoney(open.amount)}</span>
          <span className="text-xs text-muted-foreground">
            fecha {shortDate(open.closingDate)} · vence {shortDate(open.dueDate)} · {open.transactions.length}{' '}
            {open.transactions.length === 1 ? 'lançamento' : 'lançamentos'}
          </span>
        </div>
        <LimitBar card={card} used={open.amount + unpaid.reduce((sum, s) => sum + s.amount, 0)} />
      </CardContent>

      <CardFooter className="flex-col items-stretch gap-2 border-t text-sm">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Recorrentes neste cartão</span>
          <span className="tabular-nums">{recurring.length ? `${formatMoney(Math.round(monthly))}/mês` : '—'}</span>
        </div>
        {recurring.length > 0 && <p className="line-clamp-2 text-xs text-muted-foreground">{recurring.map((r) => r.name).join(', ')}</p>}
      </CardFooter>
    </Card>
  )
}

function CardDetail({
  card,
  initialMonth,
  openMonth,
  statementOf,
  onEditTransaction,
  onPay,
  onEnterTotal,
  onUndo,
  onAdd,
  ...menu
}: CardActions & {
  card: Account
  initialMonth: string
  openMonth: string
  statementOf: (card: Account, month: string) => StatementView
  onEditTransaction: (transaction: Transaction) => void
}) {
  const [month, setMonth] = useState(initialMonth)
  const s = statementOf(card, month)
  const unpaidBefore = [1, 2, 3].map((k) => statementOf(card, shiftMonth(openMonth, -k))).filter((p) => p.status !== 'paid')
  const used = (month === openMonth ? s.amount : statementOf(card, openMonth).amount) + unpaidBefore.reduce((sum, p) => sum + p.amount, 0)

  const byCategory = new Map<string, number>()
  for (const t of s.transactions) {
    const label = categoryLabel(t.category)
    byCategory.set(label, (byCategory.get(label) ?? 0) + (t.kind === 'income' ? -t.amount : t.amount))
  }
  for (const c of s.charges) byCategory.set(categoryLabel(c.item.category), (byCategory.get(categoryLabel(c.item.category)) ?? 0) + c.item.amount)
  if (s.unitemized) byCategory.set('Não detalhado', s.unitemized)
  const categories = [...byCategory].filter(([, amount]) => amount > 0).sort((a, b) => b[1] - a[1])
  const empty = s.transactions.length === 0 && s.charges.length === 0 && !s.unitemized

  return (
    <div className="flex flex-col gap-4 px-4 lg:px-6">
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" className="size-8" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Fatura anterior">
          <ChevronLeftIcon />
        </Button>
        <h2 className="min-w-44 text-center text-base font-medium">Fatura de {formatMonth(month, true)}</h2>
        <Button variant="outline" size="icon" className="size-8" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Próxima fatura">
          <ChevronRightIcon />
        </Button>
        {month !== openMonth && (
          <Button variant="ghost" size="sm" onClick={() => setMonth(openMonth)}>
            Fatura aberta
          </Button>
        )}
        <div className="ml-auto">
          <CardMenu card={card} onAdd={onAdd} {...menu} />
        </div>
      </div>

      <Card>
        <CardContent className="grid gap-6 @3xl/main:grid-cols-[1fr_1fr]">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <StatusBadge status={s.status} />
              {s.paidAt && <span className="text-xs text-muted-foreground">paga em {shortDate(s.paidAt)}</span>}
            </div>
            <span className="text-3xl font-semibold tabular-nums">{formatMoney(s.amount)}</span>
            <span className="text-sm text-muted-foreground">
              fecha {shortDate(s.closingDate)} · vence {shortDate(s.dueDate)}
              {s.record?.amount ? ' · total informado' : ''}
            </span>
            <div className="mt-3 flex flex-wrap gap-2">
              {s.status === 'paid' ? (
                <Button variant="outline" size="sm" onClick={() => onUndo(s)}>
                  Desfazer pagamento
                </Button>
              ) : (
                <Button size="sm" onClick={() => onPay(s)}>
                  <CheckIcon />
                  Pagar fatura
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => onEnterTotal(s)}>
                Informar total
              </Button>
            </div>
          </div>
          <div className="flex flex-col justify-end gap-4">
            <LimitBar card={card} used={used} />
            {categories.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {categories.map(([label, amount]) => (
                  <Badge key={label} variant="outline" className="gap-1.5">
                    {label}
                    <span className="text-muted-foreground tabular-nums">{formatMoney(amount)}</span>
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="overflow-hidden rounded-lg border">
        <Table>
          <TableHeader className="bg-muted">
            <TableRow>
              <TableHead className="pl-4">Data</TableHead>
              <TableHead>Descrição</TableHead>
              <TableHead className="hidden sm:table-cell">Categoria</TableHead>
              <TableHead className="pr-4 text-right">Valor</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {empty ? (
              <TableRow>
                <TableCell colSpan={4} className="h-32 text-center text-muted-foreground">
                  <div className="flex flex-col items-center gap-3">
                    Nenhum lançamento nesta fatura.
                    <Button variant="outline" size="sm" onClick={() => onAdd(card)}>
                      <PlusIcon />
                      Nova compra
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              <>
                {s.transactions.map((t) => (
                  <TableRow key={t.id} className="cursor-pointer" onClick={() => onEditTransaction(t)}>
                    <TableCell className="pl-4 tabular-nums">{shortDate(t.installment?.purchaseDate ?? t.date)}</TableCell>
                    <TableCell className="max-w-40 sm:max-w-96">
                      <div className="flex flex-col">
                        <span className="truncate font-medium">
                          {t.description}
                          {t.installment && (
                            <span className="ml-2 font-mono text-xs text-muted-foreground">
                              {t.installment.number}/{t.installment.count}
                            </span>
                          )}
                        </span>
                        <span className="truncate text-xs text-muted-foreground sm:hidden">{categoryLabel(t.category)}</span>
                      </div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">{categoryLabel(t.category)}</TableCell>
                    <TableCell className={cn('pr-4 text-right tabular-nums', t.kind === 'income' && 'text-primary')}>
                      {t.kind === 'income' ? '−' : ''}
                      {formatMoney(t.amount)}
                    </TableCell>
                  </TableRow>
                ))}
                {s.charges.map(({ item, date }) => (
                  <TableRow key={`${item.id}-${date}`} className="cursor-pointer" onClick={() => navigate(RECURRING_HREF)}>
                    <TableCell className="pl-4 tabular-nums">{shortDate(date)}</TableCell>
                    <TableCell className="max-w-40 sm:max-w-96">
                      <div className="flex flex-col">
                        <span className="truncate font-medium">{item.name}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          Recorrente · {FREQUENCIES[item.frequency].label.toLowerCase()}
                          {item.variable && ' · estimado'}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">{categoryLabel(item.category)}</TableCell>
                    <TableCell className={cn('pr-4 text-right tabular-nums', item.variable && 'text-muted-foreground')}>{formatMoney(item.amount)}</TableCell>
                  </TableRow>
                ))}
                {s.unitemized > 0 && (
                  <TableRow className="cursor-pointer" onClick={() => onEnterTotal(s)}>
                    <TableCell className="pl-4 text-muted-foreground">—</TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-medium">Não detalhado</span>
                        <span className="text-xs text-muted-foreground">Diferença entre o total informado e os lançamentos</span>
                      </div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell" />
                    <TableCell className="pr-4 text-right tabular-nums">{formatMoney(s.unitemized)}</TableCell>
                  </TableRow>
                )}
              </>
            )}
          </TableBody>
          {!empty && (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={2} className="pl-4 sm:hidden">
                  Total
                </TableCell>
                <TableCell colSpan={3} className="hidden pl-4 sm:table-cell">
                  Total
                </TableCell>
                <TableCell className="pr-4 text-right tabular-nums">{formatMoney(s.amount)}</TableCell>
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>
    </div>
  )
}
