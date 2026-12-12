import type { LucideIcon } from "lucide-react"
import { LandmarkIcon, PiggyBankIcon, ReceiptTextIcon, RepeatIcon, ShoppingBagIcon } from "lucide-react"
import { formatDate, formatMoney } from "@/lib/format"
import { CYCLES, categoryLabel, type Subscription } from "@/modules/expenses/subscription-types"
import { PURCHASE_CATEGORIES, billFrequency, billHref, cardLabel, isCard, scheduleLabel, type Bill, type CardPurchase } from "@/modules/expenses/types"
import { ACCOUNT_TYPES, INVESTMENT_KINDS, accountLabel, type Investment } from "@/modules/finance/types"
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
  investments: Investment[]
  bills: Bill[]
  purchases: CardPurchase[]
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

  for (const bill of s.bills) {
    items.push({
      id: `bill-${bill.id}`,
      group: "Contas e cartões",
      icon: ReceiptTextIcon,
      title: bill.name,
      subtitle: clean([
        isCard(bill) ? cardLabel(bill) || "cartão" : undefined,
        scheduleLabel(bill),
        bill.estimate ? `~${formatMoney(bill.estimate)}` : undefined,
        bill.endMonth && billFrequency(bill) !== "once" && "encerrada",
      ]),
      keywords: isCard(bill)
        ? [bill.notes, "cartão", "fatura", "crédito", bill.card?.bank ?? "", bill.card?.lastDigits ?? ""]
        : [bill.notes, "conta"],
      href: billHref(bill),
    })
  }

  const cards = new Map(s.bills.filter(isCard).map((card) => [card.id, card]))
  for (const purchase of s.purchases) {
    const card = cards.get(purchase.cardId)
    items.push({
      id: `purchase-${purchase.id}`,
      group: "Compras no cartão",
      icon: ShoppingBagIcon,
      title: purchase.description,
      subtitle: clean([
        formatMoney(purchase.amount),
        purchase.installments > 1 && `${purchase.installments}x`,
        formatDate(purchase.date),
        card && (cardLabel(card) || card.name),
      ]),
      keywords: [PURCHASE_CATEGORIES[purchase.category ?? "other"], "compra", "cartão"],
      href: "#/expenses/cards",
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
