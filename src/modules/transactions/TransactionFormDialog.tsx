import { useState, type FormEvent } from 'react'
import { CategorySelect } from '@/components/category-select'
import { Field } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { CategoryId } from '@/domain/categories'
import { formatMoney, formatMoneyInput, formatMonth, parseMoney, shiftMonth, today } from '@/lib/format'
import { firstStatementMonth, splitPurchase, statementPaidOn } from '@/modules/cards/statements'
import { AccountSelect } from '@/modules/finance/AccountSelect'
import { cardLabel, isCard, isClosed, type Account } from '@/modules/finance/types'
import { OTHER_ACCOUNT } from './month-entries'
import type { PurchaseInput, Transaction, TransactionKind } from './types'

interface TransactionFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Bank accounts and cards to pick from */
  accounts: Account[]
  /** The account a new transaction starts in (e.g. the card being viewed) */
  defaultAccountId?: string
  /** Every installment of the purchase being edited, or empty for a new one */
  group?: Transaction[]
  /** Whether a card's statement is already paid, to suggest the one a transfer pays */
  isStatementPaid?: (cardId: string, month: string) => boolean
  onSubmit: (input: PurchaseInput) => Promise<boolean>
  onDelete?: (transaction: Transaction) => void
}

export function TransactionFormDialog(props: TransactionFormDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-md">
        {props.open && <TransactionForm key={props.group?.[0]?.id ?? 'new'} {...props} />}
      </DialogContent>
    </Dialog>
  )
}

const NONE = 'none'
const MAX_INSTALLMENTS = 48

function TransactionForm({ accounts, defaultAccountId, group = [], isStatementPaid, onSubmit, onOpenChange, onDelete }: TransactionFormDialogProps) {
  const first = [...group].sort((a, b) => (a.installment?.number ?? 1) - (b.installment?.number ?? 1))[0]
  const [kind, setKind] = useState<TransactionKind>(first?.kind ?? 'expense')
  const [description, setDescription] = useState(first?.description ?? '')
  const [category, setCategory] = useState<CategoryId>(first?.category ?? 'other')
  const [amount, setAmount] = useState(first ? formatMoneyInput(group.reduce((s, t) => s + t.amount, 0)) : '')
  const [date, setDate] = useState(first?.installment?.purchaseDate ?? first?.date ?? today())
  const [accountId, setAccountId] = useState(first ? first.accountId || NONE : (defaultAccountId ?? NONE))
  const [installments, setInstallments] = useState(String(first?.installment?.count ?? 1))
  /** Empty while the statement follows the purchase date */
  const [statement, setStatement] = useState(first?.statementMonth ?? '')
  const [toAccountId, setToAccountId] = useState(first?.toAccountId || NONE)
  /** Empty while the statement a transfer pays follows the card and date */
  const [paysStatement, setPaysStatement] = useState(first?.paysStatement ?? '')
  const [notes, setNotes] = useState(first?.notes ?? '')
  const [pending, setPending] = useState(false)

  const transfer = kind === 'transfer'
  const account = accounts.find((a) => a.id === accountId)
  const onCard = !transfer && Boolean(account && isCard(account) && account.card)
  const parsed = parseMoney(amount)
  const count = onCard && kind === 'expense' ? Math.round(Number(installments)) : 1
  // A transfer needs two different accounts, one of them at least tracked here
  const sameAccount = transfer && accountId === toAccountId
  const valid =
    description.trim() !== '' && parsed !== null && parsed > 0 && date !== '' && count >= 1 && count <= MAX_INSTALLMENTS && !sameAccount

  const target = transfer ? accounts.find((a) => a.id === toAccountId) : undefined
  const payingCard = target && isCard(target) && target.card ? target : undefined
  // The payment being edited doesn't make its own statement count as paid
  const paidElsewhere = (month: string) =>
    Boolean(payingCard && isStatementPaid?.(payingCard.id, month)) && !(first?.toAccountId === payingCard?.id && first?.paysStatement === month)
  const suggestedPaid = payingCard ? statementPaidOn(payingCard.card!, date || today(), paidElsewhere) : ''
  const paidStatement = payingCard ? paysStatement || suggestedPaid : undefined
  const paidMonths = payingCard ? [...new Set([paidStatement!, ...[-2, -1, 0, 1].map((n) => shiftMonth(suggestedPaid, n))])].sort() : []

  const suggested = onCard ? firstStatementMonth(account!.card!, date || today()) : ''
  const firstStatement = onCard ? statement || suggested : undefined
  const months = onCard ? [...new Set([firstStatement!, ...[-1, 0, 1, 2].map((n) => shiftMonth(suggested, n))])].sort() : []

  function input(): PurchaseInput {
    return {
      kind,
      description: description.trim(),
      category: transfer ? 'other' : category,
      accountId: accountId === NONE ? '' : accountId,
      amount: parsed!,
      date,
      count,
      firstStatement,
      toAccountId: transfer ? (toAccountId === NONE ? '' : toAccountId) : undefined,
      paysStatement: paidStatement,
      notes: notes.trim(),
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!valid) return
    setPending(true)
    const ok = await onSubmit(input())
    setPending(false)
    if (ok) onOpenChange(false)
  }

  // A statement picked for one card or date means nothing for another: follow the new ones again
  function changeAccount(next: string) {
    setAccountId(next)
    setStatement('')
  }

  function changeDate(next: string) {
    setDate(next)
    setStatement('')
    setPaysStatement('')
  }

  function changeTo(next: string) {
    setToAccountId(next)
    setPaysStatement('')
    const card = accounts.find((a) => a.id === next && isCard(a))
    if (card && !description.trim()) setDescription(`Fatura ${card.name || cardLabel(card)}`)
  }

  function changeKind(next: TransactionKind) {
    setKind(next)
    // Categories differ between money out and money in
    setCategory(next === 'income' ? (onCard ? 'refund' : 'salary') : 'other')
    // Money leaves a bank account, never a card
    if (next === 'transfer' && (!account || isCard(account))) {
      setAccountId(accounts.find((a) => a.type === 'checking' && !isClosed(a))?.id ?? NONE)
    }
  }

  const parts = valid && count > 1 ? splitPurchase(input(), '') : []

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>{first ? 'Editar lançamento' : 'Novo lançamento'}</DialogTitle>
        <DialogDescription>
          {transfer
            ? 'Dinheiro entre contas suas, como pagar a fatura: não conta como saída nem como entrada.'
            : first?.installment
              ? `Compra em ${first.installment.count}x: a mudança vale para todas as parcelas.`
              : 'Uma compra, um Pix, um estorno, uma entrada.'}
        </DialogDescription>
      </DialogHeader>

      <div className="grid grid-cols-2 gap-4">
        <ToggleGroup
          type="single"
          variant="outline"
          value={kind}
          onValueChange={(v) => v && changeKind(v as TransactionKind)}
          className="col-span-2 w-full *:flex-1"
          aria-label="Tipo"
        >
          <ToggleGroupItem value="expense">Saída</ToggleGroupItem>
          <ToggleGroupItem value="income">Entrada</ToggleGroupItem>
          <ToggleGroupItem value="transfer">Transferência</ToggleGroupItem>
        </ToggleGroup>
        <Field label="Descrição" id="tx-description" className="col-span-2">
          <Input
            id="tx-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={transfer ? 'Ex.: Fatura do cartão, aplicação' : kind === 'income' ? 'Ex.: Salário, reembolso' : 'Ex.: Mercado, iFood'}
            autoFocus
          />
        </Field>
        <Field label={count > 1 ? 'Valor total' : 'Valor'} id="tx-amount">
          <Input id="tx-amount" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" inputMode="decimal" className="tabular-nums" />
        </Field>
        <Field label="Data" id="tx-date">
          <Input id="tx-date" type="date" value={date} onChange={(e) => changeDate(e.target.value)} />
        </Field>
        {transfer ? (
          <>
            <Field label="De" id="tx-from">
              <AccountSelect id="tx-from" value={accountId} onChange={changeAccount} accounts={accounts.filter((a) => !isCard(a))} emptyValue={NONE} emptyLabel={OTHER_ACCOUNT} />
            </Field>
            <Field label="Para" id="tx-to">
              <AccountSelect id="tx-to" value={toAccountId} onChange={changeTo} accounts={accounts} emptyValue={NONE} emptyLabel={OTHER_ACCOUNT} />
            </Field>
            {sameAccount && (
              <p className="col-span-2 text-sm text-destructive">{accountId === NONE ? 'Escolha ao menos uma conta sua.' : 'Escolha contas diferentes.'}</p>
            )}
            {payingCard && (
              <Field label="Fatura paga" id="tx-pays" className="col-span-2">
                <Select value={paidStatement} onValueChange={setPaysStatement}>
                  <SelectTrigger id="tx-pays" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {paidMonths.map((month) => (
                      <SelectItem key={month} value={month}>
                        {formatMonth(month, true)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
          </>
        ) : (
          <>
            <Field label="Categoria" id="tx-category" className="col-span-2">
              <CategorySelect id="tx-category" kind={kind} value={category} onChange={setCategory} />
            </Field>
            <Field label="Conta ou cartão" id="tx-account" className="col-span-2">
              <AccountSelect id="tx-account" value={accountId} onChange={changeAccount} accounts={accounts} emptyValue={NONE} emptyLabel="Não informar" />
            </Field>
          </>
        )}
        {onCard && (
          <>
            {kind === 'expense' && (
              <Field label="Parcelas" id="tx-installments">
                <Input id="tx-installments" value={installments} onChange={(e) => setInstallments(e.target.value)} inputMode="numeric" className="tabular-nums" />
              </Field>
            )}
            <Field label={count > 1 ? 'Primeira fatura' : 'Fatura'} id="tx-statement" className={kind === 'expense' ? undefined : 'col-span-2'}>
              <Select value={firstStatement} onValueChange={setStatement}>
                <SelectTrigger id="tx-statement" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {months.map((month) => (
                    <SelectItem key={month} value={month}>
                      {formatMonth(month, true)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </>
        )}
        {parts.length > 1 && (
          <p className="col-span-2 text-sm text-muted-foreground">
            {count}x de {formatMoney(parts[1].amount)}, até {formatMonth(parts.at(-1)!.statementMonth!, true)}
          </p>
        )}
        <Field label="Observações" optional id="tx-notes" className="col-span-2">
          <Textarea id="tx-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </Field>
      </div>

      <DialogFooter className="sm:justify-between">
        {first && onDelete ? (
          <Button type="button" variant="ghost" onClick={() => onDelete(first)} disabled={pending}>
            Excluir
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={pending || !valid}>
          {pending ? 'Salvando…' : first ? 'Salvar' : 'Adicionar'}
        </Button>
      </DialogFooter>
    </form>
  )
}
