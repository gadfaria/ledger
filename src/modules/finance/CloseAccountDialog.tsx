import { useState, type FormEvent } from 'react'
import { Field } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { formatDate, formatMoney, today } from '@/lib/format'
import { accountName, type Account, type BalanceEntry } from './types'

interface CloseAccountDialogProps {
  account: Account | null
  latest: BalanceEntry | undefined
  /** Active investments still in the account */
  investments: number
  /** Active recurring items paid from or received in it */
  recurring: number
  onClose: () => void
  onSubmit: (account: Account, date: string) => Promise<boolean>
}

export function CloseAccountDialog(props: CloseAccountDialogProps) {
  return (
    <Dialog open={props.account !== null} onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent className="sm:max-w-md">{props.account && <CloseForm key={props.account.id} {...props} account={props.account} />}</DialogContent>
    </Dialog>
  )
}

function CloseForm({ account, latest, investments, recurring, onClose, onSubmit }: CloseAccountDialogProps & { account: Account }) {
  // Balances after the closing day would be ignored, so it can't come before the last one
  const earliest = latest?.date ?? ''
  // Nor in the future: the account leaves the totals at once, so the chart must drop it by now too
  const latestAllowed = earliest > today() ? earliest : today()
  const [date, setDate] = useState(latestAllowed)
  const [pending, setPending] = useState(false)
  const valid = date !== '' && date >= earliest && date <= latestAllowed

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!valid) return
    setPending(true)
    const ok = await onSubmit(account, date)
    setPending(false)
    if (ok) onClose()
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>Encerrar conta?</DialogTitle>
        <DialogDescription>
          {accountName(account)}
          {latest ? `: o saldo de ${formatMoney(latest.amount)} deixa de contar no patrimônio a partir do encerramento.` : ' deixa de aparecer entre as contas.'} O
          histórico fica guardado, e dá para reabrir depois.
        </DialogDescription>
      </DialogHeader>
      <Field label="Data do encerramento" id="close-date">
        <Input
          id="close-date"
          type="date"
          value={date}
          min={earliest || undefined}
          max={latestAllowed}
          onChange={(e) => setDate(e.target.value)}
          aria-invalid={!valid || undefined}
        />
        {date !== '' && date < earliest && <p className="text-xs text-destructive">Não pode ser antes do último saldo, de {formatDate(earliest)}.</p>}
        {date > latestAllowed && (
          <p className="text-xs text-destructive">Não pode ser depois de {latestAllowed === today() ? 'hoje' : formatDate(latestAllowed)}.</p>
        )}
      </Field>
      {(investments > 0 || recurring > 0) && (
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground">
          {investments > 0 && (
            <li>
              {investments === 1 ? '1 aplicação ativa continua' : `${investments} aplicações ativas continuam`} nela. Registre o resgate em
              Investimentos.
            </li>
          )}
          {recurring > 0 && (
            <li>
              {recurring === 1 ? '1 recorrente ativa usa' : `${recurring} recorrentes ativas usam`} essa conta. Mude a conta em Recorrentes.
            </li>
          )}
        </ul>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
          Cancelar
        </Button>
        <Button type="submit" disabled={pending || !valid}>
          {pending ? 'Encerrando…' : 'Encerrar conta'}
        </Button>
      </DialogFooter>
    </form>
  )
}
