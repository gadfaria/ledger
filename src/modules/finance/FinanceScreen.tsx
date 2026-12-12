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
import { InvestmentsPanel } from './InvestmentsPanel'
import { NetWorthChart } from './NetWorthChart'
import { SummaryCards } from './SummaryCards'
import { useTransactions } from '@/modules/transactions/useTransactions'
import { accountLabel, type Account } from './types'
import { useFinance } from './useFinance'

export function FinanceScreen() {
  const finance = useFinance()
  const tx = useTransactions()
  const { loading, groups, total, lastUpdate, institutions, history, series } = finance
  const [creating, setCreating] = useState(false)
  const [creatingInvestment, setCreatingInvestment] = useState(false)
  const [tab, setTab] = useState<'accounts' | 'active' | 'redeemed'>('accounts')
  const [editing, setEditing] = useState<Account | null>(null)
  const [deleting, setDeleting] = useState<Account | null>(null)
  const deletingCount = deleting ? tx.transactions.filter((t) => t.accountId === deleting.id).length : 0
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const accountCount = groups.reduce((n, g) => n + g.accounts.length, 0)
  const selected = groups.flatMap((g) => g.accounts).find((a) => a.account.id === selectedId)?.account ?? null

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
              onOpen={(account) => setSelectedId(account.id)}
              onEdit={setEditing}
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
        account={editing || deleting ? null : selected}
        history={selected ? (history.get(selected.id) ?? []) : []}
        onClose={() => setSelectedId(null)}
        onAddBalance={finance.addBalance}
        onDeleteBalance={finance.deleteBalance}
        onEdit={setEditing}
        onDelete={setDeleting}
      />
      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir conta?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting && `${deleting.institution} · ${accountLabel(deleting)}`} e todo o histórico de saldos dela
              deixam de contar no patrimônio.
              {deletingCount > 0 && ` ${deletingCount === 1 ? 'O lançamento feito nela também é excluído.' : `Os ${deletingCount} lançamentos feitos nela também são excluídos.`}`}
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
