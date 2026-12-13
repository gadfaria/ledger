import { useState } from 'react'
import { PlusIcon } from 'lucide-react'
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { AccountDetailDialog } from './AccountDetailDialog'
import { AccountFormDialog, type AccountFormValues } from './AccountFormDialog'
import { AccountsTable } from './AccountsTable'
import { CloseAccountDialog } from './CloseAccountDialog'
import { InvestmentsPanel } from './InvestmentsPanel'
import { NetWorthChart } from './NetWorthChart'
import { SummaryCards } from './SummaryCards'
import { useRecurring } from '@/modules/recurring/useRecurring'
import { accountRemoval } from '@/modules/transactions/transfers'
import { useTransactions } from '@/modules/transactions/useTransactions'
import { accountLabel, isClosed, type Account } from './types'
import { useFinance } from './useFinance'

export function FinanceScreen() {
  const finance = useFinance()
  const tx = useTransactions()
  const recurring = useRecurring()
  const { loading, groups, total, lastUpdate, institutions, history, series } = finance
  const [creating, setCreating] = useState(false)
  const [creatingInvestment, setCreatingInvestment] = useState(false)
  const [tab, setTab] = useState<'accounts' | 'active' | 'redeemed'>('accounts')
  const [editing, setEditing] = useState<Account | null>(null)
  const [deleting, setDeleting] = useState<Account | null>(null)
  const [closing, setClosing] = useState<Account | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const investmentsIn = (account: Account | null) => finance.activeInvestments.filter((i) => account && i.accountId === account.id)
  // Transfers stay with the other account, so only what is really deleted counts
  const deletingCount = deleting ? accountRemoval(tx.transactions, deleting.id).filter((t) => t.deleted).length : 0
  const deletingInvestments = deleting
    ? [...finance.activeInvestments, ...finance.redeemedInvestments].filter((i) => i.accountId === deleting.id).length
    : 0

  const accountCount = groups.reduce((n, g) => n + g.accounts.length, 0)
  const selected = finance.accounts.find((a) => a.id === selectedId) ?? null

  function handleCreate(values: AccountFormValues) {
    const { amount, date, ...account } = values
    return finance.addAccount(account, amount, date)
  }

  function handleEdit(values: AccountFormValues) {
    if (!editing) return Promise.resolve(false)
    const { institution, name, type } = values
    return finance.updateAccount(editing, { institution, name, type })
  }

  return (
    <>
      <SiteHeader title="Patrimônio" />
      <PageBody>
        <SummaryCards loading={loading} total={total} lastUpdate={lastUpdate} series={series} groups={groups} />
        <div className="px-4 lg:px-6">
          <NetWorthChart loading={loading} series={series} />
        </div>
        <div className="flex flex-col gap-4 px-4 lg:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
              <TabsList>
                <TabsTrigger value="accounts">
                  Contas
                  {!loading && (
                    <Badge variant="secondary" className="tabular-nums">
                      {accountCount}
                    </Badge>
                  )}
                </TabsTrigger>
                <TabsTrigger value="active">
                  Investimentos
                  {!loading && (
                    <Badge variant="secondary" className="tabular-nums">
                      {finance.activeInvestments.length}
                    </Badge>
                  )}
                </TabsTrigger>
                <TabsTrigger value="redeemed">Resgatados</TabsTrigger>
              </TabsList>
            </Tabs>
            {tab === 'accounts' ? (
              <Button variant="outline" size="sm" onClick={() => setCreating(true)} disabled={loading}>
                <PlusIcon />
                Nova conta
              </Button>
            ) : (
              <Button variant="outline" size="sm" onClick={() => setCreatingInvestment(true)} disabled={loading}>
                <PlusIcon />
                Nova aplicação
              </Button>
            )}
          </div>
          {tab === 'accounts' ? (
            <AccountsTable
              loading={loading}
              groups={groups}
              total={total}
              closed={finance.closedAccounts}
              onOpen={(account) => setSelectedId(account.id)}
              onEdit={setEditing}
              onCloseAccount={setClosing}
              onReopen={finance.reopenAccount}
              onDelete={setDeleting}
            />
          ) : (
            <InvestmentsPanel
              finance={finance}
              view={tab}
              creating={creatingInvestment}
              onCreatingChange={setCreatingInvestment}
            />
          )}
        </div>
      </PageBody>

      <AccountFormDialog
        open={creating}
        onOpenChange={setCreating}
        institutions={institutions}
        onSubmit={handleCreate}
      />
      <AccountFormDialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        institutions={institutions}
        account={editing ?? undefined}
        onSubmit={handleEdit}
      />
      <AccountDetailDialog
        account={editing || deleting || closing ? null : selected}
        history={selected ? (history.get(selected.id) ?? []) : []}
        investments={investmentsIn(selected)}
        onClose={() => setSelectedId(null)}
        onAddBalance={finance.addBalance}
        onDeleteBalance={finance.deleteBalance}
        onEdit={setEditing}
        onCloseAccount={setClosing}
        onReopen={finance.reopenAccount}
        onDelete={setDeleting}
      />
      <CloseAccountDialog
        account={closing}
        latest={closing ? history.get(closing.id)?.[0] : undefined}
        investments={investmentsIn(closing).length}
        recurring={closing ? recurring.active.filter((r) => r.accountId === closing.id).length : 0}
        onClose={() => setClosing(null)}
        onSubmit={finance.closeAccount}
      />
      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir conta?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting && `${deleting.institution} · ${accountLabel(deleting)}`} e todo o histórico de saldos dela
              deixam de contar no patrimônio.
              {deletingCount > 0 && ` ${deletingCount === 1 ? 'O lançamento feito nela também é excluído.' : `Os ${deletingCount} lançamentos feitos nela também são excluídos.`}`}
              {deletingInvestments > 0 && ` ${deletingInvestments === 1 ? 'A aplicação nela também é excluída.' : `As ${deletingInvestments} aplicações nela também são excluídas.`}`}
              {deleting && !isClosed(deleting) && ' Para guardar o histórico, prefira encerrar a conta.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={async () => {
                if (!deleting) return
                // The account goes first: if the second write fails, its transactions are left over, not lost with the account still there
                if (await finance.deleteAccount(deleting)) {
                  if (selectedId === deleting.id) setSelectedId(null)
                  await tx.deleteForAccount(deleting.id)
                }
                setDeleting(null)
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
