import { useMemo, useRef, useState } from 'react'
import { FileUpIcon } from 'lucide-react'
import { Field } from '@/components/form-field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { currentMonth, dayOfMonth, formatDate, formatMonth, formatMoney, shiftMonth } from '@/lib/format'
import {
  findDuplicates,
  guessStatementMonth,
  learnCategories,
  markSubscriptions,
  parseNubankCsv,
  statementTotal,
  suggestCategory,
  toPurchase,
  type ImportRow,
} from './nubank-import'
import type { Subscription } from './subscription-types'
import { cardLabel, PURCHASE_CATEGORIES, type Bill, type CardPurchase, type PurchaseCategory } from './types'
import type { PurchaseInput } from './useBills'

interface ImportStatementDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  cards: Bill[]
  /** The card to start with; the first one otherwise */
  cardId?: string
  purchases: CardPurchase[]
  subscriptions: Subscription[]
  /** `amount` is the statement's real amount, or null to leave it as it is */
  onImport: (card: Bill, month: string, inputs: PurchaseInput[], amount: number | null) => Promise<boolean>
}

export function ImportStatementDialog(props: ImportStatementDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">{props.open && <ImportForm {...props} />}</DialogContent>
    </Dialog>
  )
}

interface LoadedFile {
  name: string
  rows: ImportRow[]
  errors: string[]
}

const KIND_LABELS = {
  payment: 'Pagamento da fatura anterior',
  credit: 'Crédito ou estorno',
  subscription: 'Já está em Assinaturas',
} as const

function ImportForm({ cards, cardId, purchases, subscriptions, onImport, onOpenChange }: ImportStatementDialogProps) {
  const [selectedCardId, setSelectedCardId] = useState(cardId ?? cards[0]?.id ?? '')
  const [file, setFile] = useState<LoadedFile | null>(null)
  const [pickedMonth, setPickedMonth] = useState<string | null>(null)
  /** Only rows the person toggled; the rest follow their default */
  const [toggled, setToggled] = useState<Map<number, boolean>>(new Map())
  const [categories, setCategories] = useState<Map<number, PurchaseCategory>>(new Map())
  const [setAmount, setSetAmount] = useState(true)
  const [pending, setPending] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const card = cards.find((c) => c.id === selectedCardId)
  const learned = useMemo(() => learnCategories(purchases), [purchases])
  const rows = useMemo(() => (file && card ? markSubscriptions(file.rows, subscriptions, card.id) : []), [file, card, subscriptions])
  const month = pickedMonth ?? (file && card ? guessStatementMonth(file.name, file.rows, card) : null) ?? currentMonth()
  const duplicates = useMemo(() => (card ? findDuplicates(rows, purchases, card.id, month) : new Set<number>()), [rows, purchases, card, month])

  const importable = (row: ImportRow) => row.kind === 'purchase' || row.kind === 'subscription'
  const included = (row: ImportRow) =>
    importable(row) && (toggled.get(row.line) ?? (row.kind === 'purchase' && !duplicates.has(row.line)))
  const categoryOf = (row: ImportRow) => categories.get(row.line) ?? suggestCategory(row.description, learned)
  const chosen = rows.filter(included)
  const total = statementTotal(rows)

  async function load(picked: File) {
    const parsed = parseNubankCsv(await picked.text())
    setFile({ name: picked.name, ...parsed })
    setPickedMonth(null)
    setToggled(new Map())
    setCategories(new Map())
  }

  async function handleImport() {
    if (!card) return
    setPending(true)
    const inputs = chosen.map((row) => toPurchase(row, card.id, month, categoryOf(row)))
    const ok = await onImport(card, month, inputs, setAmount && total > 0 ? total : null)
    setPending(false)
    if (ok) onOpenChange(false)
  }

  const months = [...new Set([month, ...[-2, -1, 0, 1, 2].map((n) => shiftMonth(month, n))])].sort()
  const counts = {
    new: rows.filter((r) => r.kind === 'purchase' && !duplicates.has(r.line)).length,
    duplicate: rows.filter((r) => r.kind === 'purchase' && duplicates.has(r.line)).length,
    subscription: rows.filter((r) => r.kind === 'subscription').length,
  }

  return (
    <div className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>Importar fatura do Nubank</DialogTitle>
        <DialogDescription>
          Use o arquivo CSV da fatura (no app do Nubank, abra a fatura e exporte; o arquivo chega por e-mail). Nada é salvo
          até você confirmar.
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-wrap items-end gap-4">
        {cards.length > 1 && (
          <Field label="Cartão" id="import-card" className="min-w-48">
            <Select value={selectedCardId} onValueChange={setSelectedCardId}>
              <SelectTrigger id="import-card" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {cards.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {cardLabel(c) || c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        <input
          ref={input}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            const picked = e.target.files?.[0]
            e.target.value = ''
            if (picked) void load(picked)
          }}
        />
        <Button variant={file ? 'outline' : 'default'} onClick={() => input.current?.click()} disabled={!card}>
          <FileUpIcon />
          {file ? 'Trocar arquivo' : 'Escolher arquivo CSV'}
        </Button>
        {file && <span className="truncate pb-2 text-sm text-muted-foreground">{file.name}</span>}
      </div>

      {file && file.errors.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          {file.errors.slice(0, 5).map((error) => (
            <li key={error}>{error}</li>
          ))}
          {file.errors.length > 5 && <li>E mais {file.errors.length - 5} linhas com problema.</li>}
        </ul>
      )}

      {card && file && rows.length > 0 && (
        <>
          <div className="flex flex-wrap items-end gap-4">
            <Field label="Fatura" id="import-month" className="w-52">
              <Select value={month} onValueChange={setPickedMonth}>
                <SelectTrigger id="import-month" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {months.map((m) => (
                    <SelectItem key={m} value={m}>
                      {formatMonth(m, true)} · vence {formatDate(dayOfMonth(m, card.dueDay), { day: '2-digit', month: '2-digit' })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <p className="pb-2 text-sm text-muted-foreground">
              {counts.new} {counts.new === 1 ? 'compra nova' : 'compras novas'}
              {counts.duplicate > 0 && ` · ${counts.duplicate} já ${counts.duplicate === 1 ? 'registrada' : 'registradas'}`}
              {counts.subscription > 0 && ` · ${counts.subscription} ${counts.subscription === 1 ? 'assinatura' : 'assinaturas'}`}
            </p>
          </div>

          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader className="bg-muted">
                <TableRow>
                  <TableHead className="w-10 pl-4" />
                  <TableHead>Data</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead className="w-44">Categoria</TableHead>
                  <TableHead className="pr-4 text-right">Valor</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const note = row.kind !== 'purchase' ? KIND_LABELS[row.kind] : duplicates.has(row.line) ? 'Já registrada' : null
                  const on = included(row)
                  return (
                    <TableRow key={row.line} className={on ? undefined : 'text-muted-foreground'}>
                      <TableCell className="pl-4">
                        {importable(row) && (
                          <Checkbox
                            checked={on}
                            onCheckedChange={(checked) => setToggled((m) => new Map(m).set(row.line, checked === true))}
                            aria-label={`Importar ${row.description}`}
                          />
                        )}
                      </TableCell>
                      <TableCell className="tabular-nums">{formatDate(row.date, { day: '2-digit', month: '2-digit' })}</TableCell>
                      <TableCell className="max-w-48 sm:max-w-72">
                        <div className="flex flex-col">
                          <span className="truncate font-medium">
                            {row.description}
                            {row.installment && (
                              <Badge variant="secondary" className="ml-2 tabular-nums">
                                {row.installment.number}/{row.installment.count}
                              </Badge>
                            )}
                          </span>
                          {note && <span className="text-xs">{note}</span>}
                        </div>
                      </TableCell>
                      <TableCell>
                        {importable(row) && (
                          <Select
                            value={categoryOf(row)}
                            onValueChange={(v) => setCategories((m) => new Map(m).set(row.line, v as PurchaseCategory))}
                            disabled={!on}
                          >
                            <SelectTrigger size="sm" className="w-full" aria-label={`Categoria de ${row.description}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {Object.entries(PURCHASE_CATEGORIES).map(([value, label]) => (
                                <SelectItem key={value} value={value}>
                                  {label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </TableCell>
                      <TableCell className="pr-4 text-right tabular-nums">{formatMoney(row.amount)}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>

          {total > 0 && (
            <div className="flex items-start gap-3">
              <Checkbox id="import-amount" checked={setAmount} onCheckedChange={(checked) => setSetAmount(checked === true)} className="mt-0.5" />
              <Label htmlFor="import-amount" className="flex-col items-start gap-1 font-normal">
                <span>
                  Usar <strong className="tabular-nums">{formatMoney(total)}</strong> como valor da fatura de {formatMonth(month, true)}
                </span>
                <span className="text-xs text-muted-foreground">Soma do arquivo, sem o pagamento da fatura anterior. Se ela já foi paga, continua paga.</span>
              </Label>
            </div>
          )}
        </>
      )}

      {file && rows.length === 0 && file.errors.length === 0 && <p className="text-sm text-muted-foreground">O arquivo não tem lançamentos.</p>}

      <DialogFooter>
        <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>
          Cancelar
        </Button>
        <Button onClick={handleImport} disabled={pending || !card || !file || (chosen.length === 0 && !(setAmount && total > 0))}>
          {pending
            ? 'Importando…'
            : chosen.length
              ? `Importar ${chosen.length} ${chosen.length === 1 ? 'compra' : 'compras'}`
              : 'Atualizar fatura'}
        </Button>
      </DialogFooter>
    </div>
  )
}
