import { useState, type FormEvent } from 'react'
import { CategorySelect } from '@/components/category-select'
import { Field } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { CategoryId } from '@/domain/categories'
import { formatDate, formatMoney, formatMoneyInput, parseMoney, today } from '@/lib/format'
import { AccountSelect } from '@/modules/finance/AccountSelect'
import type { Account } from '@/modules/finance/types'
import type { TransactionKind } from '@/modules/transactions/types'
import { FREQUENCIES, nextOccurrence, type Frequency, type Recurring, type RecurringInput } from './types'

interface RecurringFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  item?: Recurring
  /** Cards and bank accounts to pick from */
  accounts: Account[]
  onSubmit: (input: RecurringInput) => Promise<boolean>
}

export function RecurringFormDialog(props: RecurringFormDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        {props.open && <RecurringForm key={props.item?.id ?? 'new'} {...props} />}
      </DialogContent>
    </Dialog>
  )
}

const NONE = 'none'
const DEFAULT_CATEGORY: Record<TransactionKind, CategoryId> = { expense: 'other', income: 'salary' }

function RecurringForm({ item, accounts, onSubmit, onOpenChange }: RecurringFormDialogProps) {
  const [kind, setKind] = useState<TransactionKind>(item?.kind ?? 'expense')
  const [name, setName] = useState(item?.name ?? '')
  const [category, setCategory] = useState<CategoryId>(item?.category ?? DEFAULT_CATEGORY.expense)
  const [amountText, setAmountText] = useState(item ? formatMoneyInput(item.amount) : '')
  const [variable, setVariable] = useState(item?.variable ?? false)
  const [frequency, setFrequency] = useState<Frequency>(item?.frequency ?? 'monthly')
  const [startDate, setStartDate] = useState(item?.startDate ?? today())
  // An account that was since deleted shows as "Não informar"
  const [accountId, setAccountId] = useState(accounts.some((a) => a.id === item?.accountId) ? item!.accountId : NONE)
  const [url, setUrl] = useState(item?.url ?? '')
  const [notes, setNotes] = useState(item?.notes ?? '')
  const [pending, setPending] = useState(false)

  const amount = parseMoney(amountText)
  const valid = name.trim() !== '' && amount !== null && amount > 0 && startDate !== ''
  const next = valid ? nextOccurrence({ startDate, frequency, endDate: '' }, today()) : null
  const income = kind === 'income'

  function changeKind(next: TransactionKind) {
    setKind(next)
    setCategory(DEFAULT_CATEGORY[next])
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!valid) return
    setPending(true)
    const trimmedUrl = url.trim()
    const ok = await onSubmit({
      kind,
      name: name.trim(),
      category,
      amount: amount!,
      variable,
      frequency,
      startDate,
      accountId: accountId === NONE ? '' : accountId,
      // Typing "netflix.com" should still produce a working link
      url: trimmedUrl && !/^https?:\/\//i.test(trimmedUrl) ? `https://${trimmedUrl}` : trimmedUrl,
      notes: notes.trim(),
    })
    setPending(false)
    if (ok) onOpenChange(false)
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>{item ? 'Editar recorrente' : 'Nova recorrente'}</DialogTitle>
        <DialogDescription>O que se repete: aluguel, luz, assinaturas, salário…</DialogDescription>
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
        <Field label="Nome" id="rec-name" className="col-span-2">
          <Input id="rec-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={income ? 'Ex.: Salário' : 'Ex.: Aluguel, Netflix'} autoFocus />
        </Field>
        <Field label="Categoria" id="rec-category">
          <CategorySelect id="rec-category" kind={kind} value={category} onChange={setCategory} />
        </Field>
        <Field label="Frequência" id="rec-frequency">
          <Select value={frequency} onValueChange={(v) => setFrequency(v as Frequency)}>
            <SelectTrigger id="rec-frequency" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(FREQUENCIES).map(([value, { label }]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label={variable ? 'Valor estimado' : 'Valor'} id="rec-amount">
          <Input id="rec-amount" value={amountText} onChange={(e) => setAmountText(e.target.value)} placeholder="0,00" inputMode="decimal" className="tabular-nums" />
        </Field>
        <Field label={income ? 'Primeiro recebimento' : 'Primeiro vencimento'} id="rec-start">
          <Input id="rec-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </Field>
        <div className="col-span-2 flex items-center gap-3">
          <Checkbox id="rec-variable" checked={variable} onCheckedChange={(v) => setVariable(v === true)} />
          <Label htmlFor="rec-variable" className="font-normal">
            O valor muda a cada vez (luz, água…)
          </Label>
        </div>
        <Field label={income ? 'Recebe em' : 'Pago com'} optional id="rec-account" className="col-span-2">
          <AccountSelect id="rec-account" value={accountId} onChange={setAccountId} accounts={accounts} emptyValue={NONE} emptyLabel="Não informar" />
        </Field>
        {!income && (
          <Field label="Link para gerenciar ou cancelar" optional id="rec-url" className="col-span-2">
            <Input id="rec-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="netflix.com/account" inputMode="url" />
          </Field>
        )}
        <Field label="Observações" optional id="rec-notes" className="col-span-2">
          <Textarea id="rec-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </Field>
      </div>

      <DialogFooter className="items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {next && amount !== null ? `Próxima: ${formatDate(next)} · ${formatMoney(amount)}` : 'Informe nome, valor e a primeira data.'}
        </p>
        <Button type="submit" disabled={pending || !valid}>
          {pending ? 'Salvando…' : item ? 'Salvar' : 'Adicionar'}
        </Button>
      </DialogFooter>
    </form>
  )
}
