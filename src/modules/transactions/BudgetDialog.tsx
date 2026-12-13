import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { categoryOptions, type CategoryId } from '@/domain/categories'
import { formatMoney, formatMoneyInput, formatMonth, parseMoney } from '@/lib/format'

interface BudgetDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** YYYY-MM the limits start applying */
  month: string
  /** The limits in effect that month */
  limits: Map<CategoryId, number>
  /** That month's spending per category, as a hint */
  spent: Map<CategoryId, number>
  onSubmit: (limits: Map<CategoryId, number>) => Promise<boolean>
}

export function BudgetDialog(props: BudgetDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="flex max-h-[90svh] flex-col sm:max-w-lg">{props.open && <BudgetForm key={props.month} {...props} />}</DialogContent>
    </Dialog>
  )
}

const GROUPS = categoryOptions('expense')

function BudgetForm({ month, limits, spent, onSubmit, onOpenChange }: BudgetDialogProps) {
  const [values, setValues] = useState<Partial<Record<CategoryId, string>>>(() =>
    Object.fromEntries([...limits].map(([category, amount]) => [category, formatMoneyInput(amount)])),
  )
  const [pending, setPending] = useState(false)

  // Empty means no limit; anything else must be a valid amount
  const parsed = GROUPS.flatMap((g) => g.items).map(({ id }) => {
    const text = values[id]?.trim() ?? ''
    return { id, amount: text ? parseMoney(text) : 0 }
  })
  const invalid = new Set(parsed.filter((p) => p.amount === null || p.amount < 0).map((p) => p.id))
  const total = parsed.reduce((sum, p) => sum + (p.amount ?? 0), 0)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (invalid.size) return
    setPending(true)
    const ok = await onSubmit(new Map(parsed.map((p) => [p.id, p.amount ?? 0])))
    setPending(false)
    if (ok) onOpenChange(false)
  }

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Orçamento mensal</DialogTitle>
        <DialogDescription>
          Um limite por categoria, valendo a partir de {formatMonth(month)}. Deixe em branco para não ter limite.
        </DialogDescription>
      </DialogHeader>

      <div className="-mx-6 min-h-0 flex-1 overflow-y-auto border-y px-6">
        {GROUPS.map(({ group, items }) => (
          <fieldset key={group} className="border-b py-3 last:border-b-0">
            <legend className="sr-only">{group}</legend>
            <p aria-hidden className="mb-2 text-xs tracking-wider text-muted-foreground uppercase">
              {group}
            </p>
            <ul className="flex flex-col gap-2">
              {items.map(({ id, label }) => (
                <li key={id} className="grid grid-cols-[1fr_8rem] items-center gap-3">
                  <label htmlFor={`budget-${id}`} className="flex min-w-0 flex-col text-sm">
                    <span className="truncate">{label}</span>
                    {spent.get(id) ? (
                      <span className="truncate text-xs text-muted-foreground">
                        {formatMoney(spent.get(id)!)} em {formatMonth(month, true)}
                      </span>
                    ) : null}
                  </label>
                  <Input
                    id={`budget-${id}`}
                    value={values[id] ?? ''}
                    onChange={(e) => setValues((v) => ({ ...v, [id]: e.target.value }))}
                    placeholder="Sem limite"
                    inputMode="decimal"
                    aria-invalid={invalid.has(id) || undefined}
                    className="h-8 text-right tabular-nums"
                  />
                </li>
              ))}
            </ul>
          </fieldset>
        ))}
      </div>

      <DialogFooter className="items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {invalid.size ? 'Corrija os valores marcados.' : total ? `Total: ${formatMoney(total)} por mês` : 'Nenhum limite definido.'}
        </p>
        <Button type="submit" disabled={pending || invalid.size > 0}>
          {pending ? 'Salvando…' : 'Salvar'}
        </Button>
      </DialogFooter>
    </form>
  )
}
