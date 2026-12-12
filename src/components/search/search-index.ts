import type { LucideIcon } from "lucide-react"
import { CreditCardIcon, LandmarkIcon, PiggyBankIcon, ReceiptTextIcon, RepeatIcon, ShoppingBagIcon } from "lucide-react"
import { categoryLabel } from "@/domain/categories"
import { formatDate, formatMoney } from "@/lib/format"
import { CYCLES, type Subscription } from "@/modules/expenses/subscription-types"
import { BILLS_HREF, billFrequency, scheduleLabel, type Bill } from "@/modules/expenses/types"
import { ACCOUNT_TYPES, INVESTMENT_KINDS, accountLabel, cardLabel, type Account, type Investment } from "@/modules/finance/types"
import type { Transaction } from "@/modules/transactions/types"
import type { InstitutionGroup } from "@/modules/finance/useFinance"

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
  cards: Account[]
  investments: Investment[]
  bills: Bill[]
  transactions: Transaction[]
  subscriptions: Subscription[]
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

  for (const investment of s.investments) {
    items.push({
      id: `investment-${investment.id}`,
      group: "Patrimônio",
      icon: PiggyBankIcon,
      title: investment.name,
      subtitle: clean([
        investment.institution,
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

  for (const bill of s.bills) {
    items.push({
      id: `bill-${bill.id}`,
      group: "Contas a pagar",
      icon: ReceiptTextIcon,
      title: bill.name,
      subtitle: clean([
        scheduleLabel(bill),
        bill.estimate ? `~${formatMoney(bill.estimate)}` : undefined,
        bill.endMonth && billFrequency(bill) !== "once" && "encerrada",
      ]),
      keywords: [categoryLabel(bill.category), bill.notes, "conta"],
      href: BILLS_HREF,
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
      keywords: [categoryLabel(t.category), t.notes, t.kind === "income" ? "entrada" : "compra"],
      href: account?.type === "creditCard" ? `#/cards/${account.id}` : "#/transactions",
    })
  }

  for (const subscription of s.subscriptions) {
    items.push({
      id: `sub-${subscription.id}`,
      group: "Assinaturas",
      icon: RepeatIcon,
      title: subscription.name,
      subtitle: clean([
        `${formatMoney(subscription.amount)} ${CYCLES[subscription.cycle].label.toLowerCase()}`,
        subscription.paymentMethod,
        subscription.cancelledAt && "cancelada",
      ]),
      keywords: [categoryLabel(subscription.category), subscription.notes, "assinatura"],
      href: "#/expenses/subscriptions",
    })
  }

  return items
}

/** Lowercase without accents, so "saude" finds "Saúde" and "cnh" finds "CNH". */
export function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
}
