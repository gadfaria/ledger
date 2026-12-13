import type { LucideIcon } from "lucide-react"
import { CreditCardIcon, LandmarkIcon, PiggyBankIcon, RepeatIcon, ShoppingBagIcon } from "lucide-react"
import { categoryLabel } from "@/domain/categories"
import { formatDate, formatMoney } from "@/lib/format"
import { ACCOUNT_TYPES, INVESTMENT_KINDS, accountLabel, cardLabel, type Account, type Investment } from "@/modules/finance/types"
import type { AccountSummary, InstitutionGroup } from "@/modules/finance/useFinance"
import { RECURRING_HREF, scheduleLabel, type Recurring } from "@/modules/recurring/types"
import type { Transaction } from "@/modules/transactions/types"

export interface SearchItem {
  id: string
  group: string
  icon: LucideIcon
  title: string
  subtitle: string
  /** Extra text that matches but isn't shown (numbers, notes, part names…) */
  keywords: string[]
  href: string
}

export interface SearchSources {
  accountGroups: InstitutionGroup[]
  closedAccounts: AccountSummary[]
  cards: Account[]
  investments: Investment[]
  transactions: Transaction[]
  recurring: Recurring[]
}

const clean = (parts: (string | undefined | false)[]) => parts.filter(Boolean).join(" · ")

export function buildSearchIndex(s: SearchSources): SearchItem[] {
  const items: SearchItem[] = []

  for (const group of s.accountGroups) {
    for (const { account, latest } of group.accounts) {
      items.push({
        id: `account-${account.id}`,
        group: "Patrimônio",
        icon: LandmarkIcon,
        title: clean([account.institution, accountLabel(account)]),
        subtitle: latest ? `${formatMoney(latest.amount)} em ${formatDate(latest.date)}` : "Sem saldo",
        keywords: [ACCOUNT_TYPES[account.type], "conta", "saldo"],
        href: "#/finance",
      })
    }
  }

  for (const { account } of s.closedAccounts) {
    items.push({
      id: `account-${account.id}`,
      group: "Patrimônio",
      icon: LandmarkIcon,
      title: clean([account.institution, accountLabel(account)]),
      subtitle: `Encerrada em ${formatDate(account.closedAt!)}`,
      keywords: [ACCOUNT_TYPES[account.type], "conta", "encerrada"],
      href: "#/finance",
    })
  }

  // An investment shows its account's current institution; older ones only have the one typed
  const institutions = new Map([...s.accountGroups.flatMap((g) => g.accounts), ...s.closedAccounts].map(({ account }) => [account.id, account.institution]))
  for (const investment of s.investments) {
    items.push({
      id: `investment-${investment.id}`,
      group: "Patrimônio",
      icon: PiggyBankIcon,
      title: investment.name,
      subtitle: clean([
        institutions.get(investment.accountId ?? "") ?? investment.institution,
        formatMoney(investment.amount),
        investment.rate,
        investment.redeemedAt ? `resgatado ${formatDate(investment.redeemedAt)}` : investment.maturity && `vence ${formatDate(investment.maturity)}`,
      ]),
      keywords: [INVESTMENT_KINDS[investment.kind], "investimento", "aplicação", investment.notes],
      href: "#/finance",
    })
  }

  for (const card of s.cards) {
    items.push({
      id: `card-${card.id}`,
      group: "Cartões",
      icon: CreditCardIcon,
      title: card.name,
      subtitle: clean([cardLabel(card), card.card?.limit ? `limite ${formatMoney(card.card.limit)}` : undefined]),
      keywords: ["cartão", "fatura", "crédito", card.institution, card.card?.lastDigits ?? ""],
      href: `#/cards/${card.id}`,
    })
  }

  const accounts = new Map([...s.cards, ...s.accountGroups.flatMap((g) => g.accounts.map((a) => a.account))].map((a) => [a.id, a]))
  const groupTotals = new Map<string, number>()
  for (const t of s.transactions) if (t.installment) groupTotals.set(t.installment.groupId, (groupTotals.get(t.installment.groupId) ?? 0) + t.amount)
  const seen = new Set<string>()
  for (const t of s.transactions) {
    // One result per purchase, not per installment
    if (t.installment && seen.has(t.installment.groupId)) continue
    if (t.installment) seen.add(t.installment.groupId)
    const account = accounts.get(t.accountId)
    const total = t.installment ? (groupTotals.get(t.installment.groupId) ?? t.amount) : t.amount
    items.push({
      id: `tx-${t.id}`,
      group: "Lançamentos",
      icon: ShoppingBagIcon,
      title: t.description,
      subtitle: clean([
        `${t.kind === "income" ? "+" : ""}${formatMoney(total)}`,
        t.installment && `${t.installment.count}x`,
        formatDate(t.installment?.purchaseDate ?? t.date),
        account && (account.name || account.institution),
      ]),
      keywords: t.kind === "transfer" ? ["transferência", t.notes] : [categoryLabel(t.category), t.notes, t.kind === "income" ? "entrada" : "compra"],
      href: account?.type === "creditCard" ? `#/cards/${account.id}` : "#/transactions",
    })
  }

  for (const item of s.recurring) {
    const account = accounts.get(item.accountId)
    items.push({
      id: `recurring-${item.id}`,
      group: "Recorrentes",
      icon: RepeatIcon,
      title: item.name,
      subtitle: clean([
        `${item.kind === "income" ? "+" : ""}${item.variable ? "~" : ""}${formatMoney(item.amount)}`,
        scheduleLabel(item),
        account && (account.name || account.institution),
        item.endDate && "encerrada",
      ]),
      keywords: [categoryLabel(item.category), item.notes, item.kind === "income" ? "entrada" : "conta assinatura"],
      href: RECURRING_HREF,
    })
  }

  return items
}

/** Lowercase without accents, so "saude" finds "Saúde" and "cnh" finds "CNH". */
export function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
}
