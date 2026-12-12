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
import { formatDate, formatMoneyInput, parseMoney, today } from '@/lib/format'
import type { OccurrenceValues } from './settle'
import type { Occurrence } from './types'

interface OccurrenceDialogProps {
  /** The occurrence being entered; null closes the dialog */
  occurrence: Occurrence | null
  /** Opened from "Pagar" or "Receber": starts as done */
  markDone: boolean
  onClose: () => void
  onSubmit: (occurrence: Occurrence, values: OccurrenceValues, newFiles: File[], removed: Attachment[]) => Promise<boolean>
}

export function OccurrenceDialog(props: OccurrenceDialogProps) {
  return (
    <Dialog open={props.occurrence !== null} onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-md">
        {props.occurrence && <OccurrenceForm key={`${props.occurrence.item.id}-${props.occurrence.date}`} {...props} occurrence={props.occurrence} />}
      </DialogContent>
    </Dialog>
  )
}

function OccurrenceForm({ occurrence, markDone, onClose, onSubmit }: OccurrenceDialogProps & { occurrence: Occurrence }) {
  const { item, transaction } = occurrence
  const income = item.kind === 'income'
  // On a card the statement pays it: entering the amount is all there is to do
  const onCard = occurrence.status === 'onCard' || (transaction !== undefined && Boolean(transaction.statementMonth))
  const [amount, setAmount] = useState(occurrence.amount ? formatMoneyInput(occurrence.amount) : '')
  const [done, setDone] = useState(onCard || markDone || occurrence.status === 'done')
  const [paidAt, setPaidAt] = useState(transaction && !transaction.pending ? transaction.date : today())
  const [notes, setNotes] = useState(transaction?.notes ?? '')
  const [newFiles, setNewFiles] = useState<File[]>([])
  const [removed, setRemoved] = useState<Attachment[]>([])
  const [pending, setPending] = useState(false)

  const parsed = parseMoney(amount)
  const existing = (transaction?.attachments ?? []).filter((a) => !removed.some((r) => r.id === a.id))
  const valid = parsed !== null && parsed > 0 && (!done || paidAt !== '')

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!valid) return
    setPending(true)
    const ok = await onSubmit(occurrence, { amount: parsed!, done, paidAt: onCard ? occurrence.date : paidAt, notes: notes.trim() }, newFiles, removed)
    setPending(false)
    if (ok) onClose()
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>{item.name}</DialogTitle>
        <DialogDescription>
          {onCard ? 'No cartão' : income ? 'Previsto para' : 'Vence em'} {formatDate(occurrence.date)}
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-4">
        <Field label="Valor" id="occurrence-amount">
          <Input id="occurrence-amount" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" inputMode="decimal" className="tabular-nums" autoFocus />
        </Field>
        {!onCard && (
          <div className="flex items-center gap-3">
            <Checkbox id="occurrence-done" checked={done} onCheckedChange={(v) => setDone(v === true)} />
            <Label htmlFor="occurrence-done">{income ? 'Já recebi' : 'Já paguei'}</Label>
            {done && (
              <Input
                id="occurrence-paid-at"
                type="date"
                value={paidAt}
                onChange={(e) => setPaidAt(e.target.value)}
                className="ml-auto w-40"
                aria-label={income ? 'Data do recebimento' : 'Data do pagamento'}
              />
            )}
          </div>
        )}
        <Field label="Observações" optional id="occurrence-notes">
          <Textarea id="occurrence-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder={item.variable && !income ? 'Ex.: consumo 210 kWh' : undefined} />
        </Field>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">{income ? 'Comprovante' : 'Boleto ou comprovante'}</span>
          <AttachmentPicker onFiles={(files) => setNewFiles((f) => [...f, ...files])} disabled={pending} />
        </div>
        {existing.length > 0 && <AttachmentGrid attachments={existing} onRemove={(a) => setRemoved((r) => [...r, a])} />}
        {newFiles.length > 0 && <PendingFileList files={newFiles} onRemove={(i) => setNewFiles((f) => f.filter((_, j) => j !== i))} />}
      </div>

      <DialogFooter>
        <Button type="submit" disabled={pending || !valid}>
          {pending ? (newFiles.length ? 'Enviando…' : 'Salvando…') : onCard || !done ? 'Salvar valor' : income ? 'Salvar como recebida' : 'Salvar como paga'}
        </Button>
      </DialogFooter>
    </form>
  )
}
