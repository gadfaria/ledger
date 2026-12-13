import { useState } from "react"
import { navigate } from "@/lib/navigate"
import { Loader2Icon } from "lucide-react"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { MODULES } from "@/modules"
import { useFinance } from "@/modules/finance/useFinance"
import { useRecurring } from "@/modules/recurring/useRecurring"
import { useTransactions } from "@/modules/transactions/useTransactions"
import { buildSearchIndex, normalize, type SearchItem } from "./search-index"

/**
 * Every word typed must appear somewhere in the item, ignoring case and accents.
 * Item values start with a unique id (cmdk needs one); it is skipped so that typing
 * digits doesn't match pieces of UUIDs.
 */
function filter(value: string, search: string, keywords?: string[]): number {
  const text = value.slice(value.indexOf(" ") + 1)
  const haystack = normalize([text, ...(keywords ?? [])].join(" "))
  return normalize(search)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word))
    ? 1
    : 0
}

export function SearchDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Buscar"
      description="Busque em contas, investimentos e gastos"
      className="sm:max-w-xl"
    >
      {/* Mounted only while open, so the collections load on demand. */}
      {open && <SearchPanel onNavigate={() => onOpenChange(false)} />}
    </CommandDialog>
  )
}

function SearchPanel({ onNavigate }: { onNavigate: () => void }) {
  const [search, setSearch] = useState("")
  const finance = useFinance()
  const recurring = useRecurring()
  const tx = useTransactions()
  const loading = finance.loading || recurring.loading || tx.loading

  const items = loading
    ? []
    : buildSearchIndex({
        accountGroups: finance.groups,
        closedAccounts: finance.closedAccounts,
        cards: finance.cards,
        investments: [...finance.activeInvestments, ...finance.redeemedInvestments],
        transactions: tx.transactions,
        recurring: recurring.all,
      })

  const groups = new Map<string, SearchItem[]>()
  for (const item of items) groups.set(item.group, [...(groups.get(item.group) ?? []), item])

  function go(href: string) {
    navigate(href)
    onNavigate()
  }

  return (
    <Command filter={filter}>
      <CommandInput
        value={search}
        onValueChange={setSearch}
        placeholder="Buscar lançamento, cartão, conta, assinatura…"
      />
      <CommandList className="max-h-[60svh]">
        {loading && search && (
          <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2Icon className="size-4 animate-spin" />
            Carregando dados…
          </div>
        )}
        {!loading && <CommandEmpty>Nada encontrado para “{search}”.</CommandEmpty>}

        <CommandGroup heading="Páginas">
          {MODULES.map((module) => (
            <CommandItem
              key={module.id}
              value={`page-${module.id} ${module.name}`}
              keywords={["ir para", "página"]}
              onSelect={() => go(`#/${module.id}`)}
            >
              <module.icon />
              {module.name}
            </CommandItem>
          ))}
        </CommandGroup>

        {/* With an empty box only the pages show; results appear once you type. */}
        {search.trim() !== "" &&
          [...groups.entries()].map(([group, list]) => (
            <CommandGroup key={group} heading={group}>
              {list.map((item) => (
                <CommandItem
                  key={item.id}
                  value={`${item.id} ${item.title} ${item.subtitle}`}
                  keywords={item.keywords.filter(Boolean)}
                  onSelect={() => go(item.href)}
                >
                  <item.icon />
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate">{item.title}</span>
                    {item.subtitle && <span className="truncate text-xs text-muted-foreground">{item.subtitle}</span>}
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
      </CommandList>
    </Command>
  )
}
