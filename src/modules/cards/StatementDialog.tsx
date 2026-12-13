import { useState, type FormEvent } from 'react'
import { AttachmentGrid, AttachmentPicker, PendingFileList } from '@/components/attachments'
import { Field } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { Attachment } from '@/domain/types'
import { formatMoney, formatMoneyInput, formatMonth, parseMoney, today } from '@/lib/format'
import { AccountSelect } from '@/modules/finance/AccountSelect'
import { cardLabel, guessPayer, isCard, type Account } from '@/modules/finance/types'
import type { StatementInput, StatementSaveOptions } from '@/modules/transactions/useTransactions'
import type { StatementView } from './statements'

interface StatementDialogProps {
  /** The statement being paid or corrected; null closes the dialog */
  statement: StatementView | null
  /** Opened from "Pagar": starts with "Já paguei" checked */
  markPaid: boolean
  /** Bank accounts it can be paid from */
  accounts: Account[]
  onClose: () => void
  onSubmit: (statement: StatementView, input: StatementInput, options: StatementSaveOptions) => Promise<boolean>
}

const NONE = 'none'

export function StatementDialog(props: StatementDialogProps) {
  return (
    <Dialog open={props.statement !== null} onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-md">
        {props.statement && <StatementForm key={`${props.statement.card.id}-${props.statement.month}`} {...props} statement={props.statement} />}
      </DialogContent>
    </Dialog>
  )
}

function StatementForm({ statement, markPaid, accounts, onClose, onSubmit }: StatementDialogProps & { statement: StatementView }) {
  const { record, payment } = statement
  const payers = accounts.filter((a) => !isCard(a))
  const [amount, setAmount] = useState(statement.amount ? formatMoneyInput(statement.amount) : '')
  const [paid, setPaid] = useState(markPaid || Boolean(statement.paidAt))
  const [paidAt, setPaidAt] = useState(statement.paidAt || today())
  // A statement marked paid before this existed has no transfer: keep it that way unless one is picked
  const [payFrom, setPayFrom] = useState(
    payment ? payment.accountId || NONE : record?.paidAt ? NONE : (guessPayer(statement.card, payers)?.id ?? NONE),
  )
  const [notes, setNotes] = useState(record?.notes ?? '')
  const [newFiles, setNewFiles] = useState<File[]>([])
  const [removed, setRemoved] = useState<Attachment[]>([])
  const [pending, setPending] = useState(false)

  const parsed = amount.trim() ? parseMoney(amount) : 0
  const existing = (record?.attachments ?? []).filter((a) => !removed.some((r) => r.id === a.id))
  const valid = parsed !== null && (!paid || paidAt !== '')

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!valid) return
    setPending(true)
    // The same total as the transactions is not stored, so the statement keeps following them
    const total = parsed === statement.itemized ? 0 : parsed!
    const paidAmount = total || statement.itemized
    // Only unpaying removes the transfer; with no account picked, one already there stays as it is
    const payment = !paid
      ? null
      : payFrom !== NONE && paidAmount > 0
        ? { accountId: payFrom, amount: paidAmount, description: `Fatura ${statement.card.name || cardLabel(statement.card)}` }
        : undefined
    const ok = await onSubmit(statement, { amount: total, paidAt: paid ? paidAt : '', notes: notes.trim() }, { newFiles, removed, payment })
    setPending(false)
    if (ok) onClose()
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>{statement.card.name}</DialogTitle>
        <DialogDescription className="first-letter:uppercase">Fatura de {formatMonth(statement.month)}</DialogDescription>
      </DialogHeader>

      <div className="grid gap-4">
        <Field label="Total da fatura" id="statement-amount">
          <Input id="statement-amount" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" inputMode="decimal" className="tabular-nums" autoFocus />
          <span className="text-xs text-muted-foreground">
            Lançamentos desta fatura: <span className="tabular-nums">{formatMoney(statement.itemized)}</span>. Um total maior aparece como “não detalhado”.
          </span>
        </Field>
        <div className="flex items-center gap-3">
          <Checkbox id="statement-paid" checked={paid} onCheckedChange={(v) => setPaid(v === true)} />
          <Label htmlFor="statement-paid">Já paguei</Label>
          {paid && (
            <Input id="statement-paid-at" type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} className="ml-auto w-40" aria-label="Data do pagamento" />
          )}
        </div>
        {paid && payers.length > 0 && (
          <Field label="Pago com" id="statement-pay-from">
            <AccountSelect id="statement-pay-from" value={payFrom} onChange={setPayFrom} accounts={payers} emptyValue={NONE} emptyLabel="Não informar" />
            <span className="text-xs text-muted-foreground">Entra em Lançamentos como transferência: não conta como gasto de novo.</span>
          </Field>
        )}
        <Field label="Observações" optional id="statement-notes">
          <Textarea id="statement-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </Field>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Fatura ou comprovante</span>
          <AttachmentPicker onFiles={(files) => setNewFiles((f) => [...f, ...files])} disabled={pending} />
        </div>
        {existing.length > 0 && <AttachmentGrid attachments={existing} onRemove={(a) => setRemoved((r) => [...r, a])} />}
        {newFiles.length > 0 && <PendingFileList files={newFiles} onRemove={(i) => setNewFiles((f) => f.filter((_, j) => j !== i))} />}
      </div>

      <DialogFooter>
        <Button type="submit" disabled={pending || !valid}>
          {pending ? (newFiles.length ? 'Enviando…' : 'Salvando…') : paid ? 'Salvar como paga' : 'Salvar'}
        </Button>
      </DialogFooter>
    </form>
  )
}
