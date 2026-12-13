import { useMemo, useRef, useState } from 'react'
import { FileUpIcon } from 'lucide-react'
import { Field } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { categoryOptions, type CategoryId } from '@/domain/categories'
import { decodeText } from '@/lib/csv'
import { formatDate, formatMoney, formatMonth } from '@/lib/format'
import { cn } from '@/lib/utils'
import { learnCategories } from '@/modules/cards/nubank-import'
import { statementPaidOn } from '@/modules/cards/statements'
import { AccountSelect } from '@/modules/finance/AccountSelect'
import { accountName, isCard, isClosed, type Account } from '@/modules/finance/types'
import type { Recurring } from '@/modules/recurring/types'
import { bankWrite, parseBankFile, suggestRows, type BankChoice, type BankFile, type BankRow, type BankWrite } from './bank-import'
import { OTHER_ACCOUNT } from './month-entries'
import type { Transaction } from './types'

interface BankImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Every account, cards included: bank accounts to import into, and where transfers go */
  accounts: Account[]
  /** The account to start with; the first one otherwise */
  accountId?: string
  transactions: Transaction[]
  recurring: Recurring[]
  isStatementPaid: (cardId: string, month: string) => boolean
  /** The date of an account's newest balance, to offer the file's when it is newer */
  lastBalanceDate: (accountId: string) => string | undefined
  /** `balance` is the file's closing balance to record, or null */
  onImport: (account: Account, writes: BankWrite[], balance: { amount: number; date: string } | null) => Promise<boolean>
}

export function BankImportDialog(props: BankImportDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-4xl">{props.open && <ImportForm {...props} />}</DialogContent>
    </Dialog>
  )
}

interface LoadedFile extends BankFile {
  name: string
}

/** A row's target in the review: `cat:<category>` or `to:<account id>` ('' for an account not tracked here). */
const targetOf = (choice: BankChoice) => (choice.kind === 'transfer' ? `to:${choice.otherAccountId}` : `cat:${choice.category}`)

function ImportForm({ accounts, accountId, transactions, recurring, isStatementPaid, lastBalanceDate, onImport, onOpenChange }: BankImportDialogProps) {
  const banks = accounts.filter((a) => !isCard(a) && !isClosed(a))
  const [selectedId, setSelectedId] = useState(banks.find((a) => a.id === accountId)?.id ?? banks[0]?.id ?? '')
  const [file, setFile] = useState<LoadedFile | null>(null)
  /** Only rows the person changed; the rest follow their suggestion */
  const [toggled, setToggled] = useState<Map<number, boolean>>(new Map())
  const [targets, setTargets] = useState<Map<number, string>>(new Map())
  const [useBalance, setUseBalance] = useState<boolean | null>(null)
  const [pending, setPending] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const account = banks.find((a) => a.id === selectedId)
  const learned = useMemo(() => ({ expense: learnCategories(transactions), income: learnCategories(transactions, 'income') }), [transactions])
  const suggestions = useMemo(
    () => (account && file ? suggestRows(file.rows, { account, accounts, transactions, recurring, isStatementPaid }, learned) : new Map()),
    [account, file, accounts, transactions, recurring, isStatementPaid, learned],
  )
  const rows = file && account ? file.rows : []

  function choiceOf(row: BankRow): BankChoice {
    const suggested = suggestions.get(row.line)!
    const target = targets.get(row.line)
    if (!target || target === targetOf(suggested)) return suggested
    if (target.startsWith('cat:')) {
      return { kind: row.amount < 0 ? 'expense' : 'income', category: target.slice(4) as CategoryId, otherAccountId: '', recurring: suggested.recurring }
    }
    const other = target.slice(3)
    const card = row.amount < 0 ? accounts.find((a) => a.id === other && isCard(a) && a.card) : undefined
    const paysStatement = card ? statementPaidOn(card.card!, row.date, (m) => isStatementPaid(card.id, m)) : undefined
    return { kind: 'transfer', category: 'other', otherAccountId: other, paysStatement }
  }

  const included = (row: BankRow) => toggled.get(row.line) ?? !suggestions.get(row.line)?.duplicate
  const chosen = rows.filter(included)
  const balance = file?.balance
  const balanceNewer = balance && account ? balance.date >= (lastBalanceDate(account.id) ?? '') : false
  const recordBalance = Boolean(balance) && (useBalance ?? balanceNewer)

  /** Choices made for one file or account mean nothing for another: rows follow their suggestions again. */
  function resetChoices() {
    setToggled(new Map())
    setTargets(new Map())
    setUseBalance(null)
  }

  async function load(picked: File) {
    const parsed = parseBankFile(decodeText(await picked.arrayBuffer()))
    setFile({ name: picked.name, ...parsed })
    resetChoices()
  }

  function changeAccount(id: string) {
    setSelectedId(id)
    resetChoices()
  }

  async function handleImport() {
    if (!account) return
    setPending(true)
    const writes = chosen.map((row) => bankWrite(row, choiceOf(row), account.id))
    const ok = await onImport(account, writes, recordBalance && balance ? balance : null)
    setPending(false)
    if (ok) onOpenChange(false)
  }

  const counts = {
    duplicate: rows.filter((r) => suggestions.get(r.line)?.duplicate).length,
    transfer: chosen.filter((r) => choiceOf(r).kind === 'transfer').length,
    recurring: chosen.filter((r) => choiceOf(r).recurring).length,
  }

  return (
    <div className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>Importar extrato da conta</DialogTitle>
        <DialogDescription>
          Use o CSV do extrato do Nubank (no app, Conta › Extrato › Exportar) ou o arquivo OFX do seu banco. Pagamentos de fatura e aplicações entram como
          transferências. Nada é salvo até você confirmar.
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-wrap items-end gap-4">
        {banks.length > 1 && (
          <Field label="Conta" id="bank-import-account" className="min-w-56">
            <AccountSelect id="bank-import-account" value={selectedId} onChange={changeAccount} accounts={banks} emptyValue="none" emptyLabel="Escolha a conta" />
          </Field>
        )}
        <input
          ref={input}
          type="file"
          accept=".csv,.ofx,text/csv,application/x-ofx"
          className="hidden"
          onChange={(e) => {
            const picked = e.target.files?.[0]
            e.target.value = ''
            if (picked) void load(picked)
          }}
        />
        <Button variant={file ? 'outline' : 'default'} onClick={() => input.current?.click()} disabled={!account}>
          <FileUpIcon />
          {file ? 'Trocar arquivo' : 'Escolher arquivo'}
        </Button>
        {file && <span className="truncate pb-2 text-sm text-muted-foreground">{file.name}</span>}
      </div>

      {banks.length === 0 && <p className="text-sm text-muted-foreground">Cadastre uma conta em Patrimônio para importar o extrato dela.</p>}

      {file && file.errors.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          {file.errors.slice(0, 5).map((error) => (
            <li key={error}>{error}</li>
          ))}
          {file.errors.length > 5 && <li>E mais {file.errors.length - 5} linhas com problema.</li>}
        </ul>
      )}

      {account && rows.length > 0 && (
        <>
          <p className="text-sm text-muted-foreground">
            {chosen.length} {chosen.length === 1 ? 'lançamento selecionado' : 'lançamentos selecionados'}
            {counts.transfer > 0 && ` · ${counts.transfer} ${counts.transfer === 1 ? 'transferência' : 'transferências'}`}
            {counts.recurring > 0 && ` · ${counts.recurring} ${counts.recurring === 1 ? 'recorrente' : 'recorrentes'}`}
            {counts.duplicate > 0 && ` · ${counts.duplicate} já ${counts.duplicate === 1 ? 'registrado' : 'registrados'}`}
          </p>

          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader className="bg-muted">
                <TableRow>
                  <TableHead className="w-10 pl-4" />
                  <TableHead>Data</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead className="w-52">Categoria ou destino</TableHead>
                  <TableHead className="pr-4 text-right">Valor</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const suggested = suggestions.get(row.line)
                  const choice = choiceOf(row)
                  const on = included(row)
                  const note = suggested?.duplicate
                    ? 'Já registrado'
                    : choice.paysStatement
                      ? `Paga a fatura de ${formatMonth(choice.paysStatement, true)}`
                      : choice.recurring
                        ? `Recorrente: ${choice.recurring.item.name}`
                        : choice.kind === suggested?.kind
                          ? suggested?.note
                          : undefined
                  return (
                    <TableRow key={row.line} className={on ? undefined : 'text-muted-foreground'}>
                      <TableCell className="pl-4">
                        <Checkbox
                          checked={on}
                          onCheckedChange={(checked) => setToggled((m) => new Map(m).set(row.line, checked === true))}
                          aria-label={`Importar ${row.description}`}
                        />
                      </TableCell>
                      <TableCell className="tabular-nums">{formatDate(row.date, { day: '2-digit', month: '2-digit' })}</TableCell>
                      <TableCell className="max-w-48 sm:max-w-72">
                        <div className="flex flex-col">
                          <span className="truncate font-medium" title={row.memo}>
                            {row.description}
                          </span>
                          {note && <span className="text-xs">{note}</span>}
                        </div>
                      </TableCell>
                      <TableCell>
                        <TargetSelect
                          row={row}
                          value={targetOf(choice)}
                          onChange={(v) => setTargets((m) => new Map(m).set(row.line, v))}
                          accounts={accounts.filter((a) => a.id !== account.id && !isClosed(a) && (row.amount < 0 || !isCard(a)))}
                          disabled={!on}
                        />
                      </TableCell>
                      <TableCell className={cn('pr-4 text-right tabular-nums', row.amount > 0 && choice.kind !== 'transfer' && 'text-primary')}>
                        {row.amount > 0 ? '+' : ''}
                        {formatMoney(row.amount)}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>

          {balance && (
            <div className="flex items-start gap-3">
              <Checkbox id="bank-import-balance" checked={recordBalance} onCheckedChange={(checked) => setUseBalance(checked === true)} className="mt-0.5" />
              <Label htmlFor="bank-import-balance" className="flex-col items-start gap-1 font-normal">
                <span>
                  Atualizar o saldo de {accountName(account)} para <strong className="tabular-nums">{formatMoney(balance.amount)}</strong> em {formatDate(balance.date)}
                </span>
                {!balanceNewer && <span className="text-xs text-muted-foreground">Já existe um saldo mais recente para esta conta.</span>}
              </Label>
            </div>
          )}
        </>
      )}

      {file && account && rows.length === 0 && file.errors.length === 0 && <p className="text-sm text-muted-foreground">O arquivo não tem lançamentos.</p>}

      <DialogFooter>
        <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>
          Cancelar
        </Button>
        <Button onClick={handleImport} disabled={pending || !account || (chosen.length === 0 && !recordBalance)}>
          {pending
            ? 'Importando…'
            : chosen.length
              ? `Importar ${chosen.length} ${chosen.length === 1 ? 'lançamento' : 'lançamentos'}`
              : 'Atualizar saldo'}
        </Button>
      </DialogFooter>
    </div>
  )
}

/** A category for money out (or in), or the person's other account the money moved to (or came from). */
function TargetSelect({
  row,
  value,
  onChange,
  accounts,
  disabled,
}: {
  row: BankRow
  value: string
  onChange: (value: string) => void
  accounts: Account[]
  disabled: boolean
}) {
  const out = row.amount < 0
  const arrow = out ? '→' : '←'
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger size="sm" className="w-full" aria-label={`Categoria ou destino de ${row.description}`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-h-80">
        <SelectGroup>
          <SelectLabel>Transferência</SelectLabel>
          {accounts.map((a) => (
            <SelectItem key={a.id} value={`to:${a.id}`}>
              {arrow} {accountName(a)}
            </SelectItem>
          ))}
          <SelectItem value="to:">
            {arrow} {OTHER_ACCOUNT}
          </SelectItem>
        </SelectGroup>
        {categoryOptions(out ? 'expense' : 'income').map(({ group, items }) => (
          <SelectGroup key={group}>
            <SelectLabel>{group}</SelectLabel>
            {items.map((item) => (
              <SelectItem key={item.id} value={`cat:${item.id}`}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  )
}
