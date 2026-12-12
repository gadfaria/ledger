import { useState, type FormEvent } from 'react'
import { CategorySelect } from '@/components/category-select'
import { Field } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { CategoryId } from '@/domain/categories'
import { formatMoney, formatMoneyInput, formatMonth, parseMoney, shiftMonth, today } from '@/lib/format'
import { firstStatementMonth, splitPurchase } from '@/modules/cards/statements'
import { isCard, type Account } from '@/modules/finance/types'
import { accountName } from './month-entries'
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

function TransactionForm({ accounts, defaultAccountId, group = [], onSubmit, onOpenChange, onDelete }: TransactionFormDialogProps) {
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
  const [notes, setNotes] = useState(first?.notes ?? '')
  const [pending, setPending] = useState(false)

  const account = accounts.find((a) => a.id === accountId)
  const onCard = Boolean(account && isCard(account) && account.card)
  const parsed = parseMoney(amount)
  const count = onCard && kind === 'expense' ? Math.round(Number(installments)) : 1
  const valid = description.trim() !== '' && parsed !== null && parsed > 0 && date !== '' && count >= 1 && count <= MAX_INSTALLMENTS

  const suggested = onCard ? firstStatementMonth(account!.card!, date || today()) : ''
  const firstStatement = onCard ? statement || suggested : undefined
  const months = onCard ? [...new Set([firstStatement!, ...[-1, 0, 1, 2].map((n) => shiftMonth(suggested, n))])].sort() : []

  const cards = accounts.filter(isCard)
  const banks = accounts.filter((a) => !isCard(a))

  function input(): PurchaseInput {
    return {
      kind,
      description: description.trim(),
      category,
      accountId: accountId === NONE ? '' : accountId,
      amount: parsed!,
      date,
      count,
      firstStatement,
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
  }

  function changeKind(next: TransactionKind) {
    setKind(next)
    // Categories differ between money out and money in
    setCategory(next === 'income' ? (onCard ? 'refund' : 'salary') : 'other')
  }

  const parts = valid && count > 1 ? splitPurchase(input(), '') : []

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>{first ? 'Editar lançamento' : 'Novo lançamento'}</DialogTitle>
        <DialogDescription>
          {first?.installment ? `Compra em ${first.installment.count}x: a mudança vale para todas as parcelas.` : 'Uma compra, um Pix, um estorno, uma entrada.'}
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
        </ToggleGroup>
        <Field label="Descrição" id="tx-description" className="col-span-2">
          <Input
            id="tx-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={kind === 'income' ? 'Ex.: Salário, reembolso' : 'Ex.: Mercado, iFood'}
            autoFocus
          />
        </Field>
        <Field label={count > 1 ? 'Valor total' : 'Valor'} id="tx-amount">
          <Input id="tx-amount" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" inputMode="decimal" className="tabular-nums" />
        </Field>
        <Field label="Data" id="tx-date">
          <Input id="tx-date" type="date" value={date} onChange={(e) => changeDate(e.target.value)} />
        </Field>
        <Field label="Categoria" id="tx-category" className="col-span-2">
          <CategorySelect id="tx-category" kind={kind} value={category} onChange={setCategory} />
        </Field>
        <Field label="Conta ou cartão" id="tx-account" className="col-span-2">
          <Select value={accountId} onValueChange={changeAccount}>
            <SelectTrigger id="tx-account" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Não informar</SelectItem>
              {cards.length > 0 && (
                <SelectGroup>
                  <SelectLabel>Cartões</SelectLabel>
                  {cards.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {accountName(a)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
              {banks.length > 0 && (
                <SelectGroup>
                  <SelectLabel>Contas</SelectLabel>
                  {banks.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {accountName(a)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
            </SelectContent>
          </Select>
        </Field>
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
