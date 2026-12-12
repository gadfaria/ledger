import { useState } from "react"
import { DatabaseBackupIcon, EyeIcon, EyeOffIcon, LogOutIcon, SearchIcon } from "lucide-react"
import { useAuth } from "@/auth/context"
import { BackupDialog } from "@/components/backup-dialog"
import { MockBanner, OfflineBanner } from "@/components/offline-banner"
import { useSearch } from "@/components/search/context"
import { SearchProvider } from "@/components/search/search-provider"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { setValuesHidden, useValuesHidden } from "@/lib/privacy"
import { cn } from "@/lib/utils"
import { NAV } from "@/modules"

/** `activeHref` is the nav entry for the current route, e.g. "#/expenses/subscriptions". */
export function AppLayout({ activeHref, children }: { activeHref: string; children: React.ReactNode }) {
  return (
    <SearchProvider>
      <div className="flex min-h-svh flex-col" style={{ "--header-height": "calc(var(--spacing) * 14)" } as React.CSSProperties}>
        <TopBar activeHref={activeHref} />
        <MockBanner />
        <OfflineBanner />
        <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col">{children}</main>
      </div>
    </SearchProvider>
  )
}

function TopBar({ activeHref }: { activeHref: string }) {
  const search = useSearch()
  const hidden = useValuesHidden()

  return (
    <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-6 px-4 lg:px-6">
        <a href="#/" className="flex h-14 items-center font-mono text-[15px] font-semibold tracking-wider text-foreground">
          LEDGER<span className="text-primary">_</span>
        </a>
        <nav
          aria-label="Principal"
          className="order-last -mx-4 flex w-[calc(100%+2rem)] gap-1 overflow-x-auto px-4 pb-3 text-sm [scrollbar-width:none] md:order-none md:mx-0 md:w-auto md:p-0"
        >
          {NAV.map((item) => (
            <a
              key={item.href}
              href={item.href}
              aria-current={item.href === activeHref ? "page" : undefined}
              className={cn(
                "shrink-0 rounded-md px-3 py-1.5 whitespace-nowrap",
                item.href === activeHref ? "bg-primary font-semibold text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex h-14 items-center gap-2">
          <Button variant="outline" size="sm" className="hidden gap-2 text-muted-foreground sm:flex" onClick={() => search.setOpen(true)}>
            <SearchIcon />
            Buscar
            <kbd className="font-mono text-[10px]">⌘K</kbd>
          </Button>
          <Button variant="ghost" size="icon" className="size-9 sm:hidden" onClick={() => search.setOpen(true)} aria-label="Buscar">
            <SearchIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-9"
            onClick={() => setValuesHidden(!hidden)}
            aria-label={hidden ? "Mostrar valores" : "Ocultar valores"}
            aria-pressed={hidden}
            title={hidden ? "Mostrar valores" : "Ocultar valores"}
          >
            {hidden ? <EyeOffIcon /> : <EyeIcon />}
          </Button>
          <UserMenu />
        </div>
      </div>
    </header>
  )
}

function UserMenu() {
  const { session, signOut } = useAuth()
  const [backupOpen, setBackupOpen] = useState(false)
  if (!session) return null
  const initials = session.name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-9 rounded-full" aria-label="Conta e backup">
            <Avatar className="size-8">
              <AvatarImage src={session.picture} alt="" referrerPolicy="no-referrer" />
              <AvatarFallback className="text-xs">{initials}</AvatarFallback>
            </Avatar>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          <DropdownMenuLabel className="font-normal">
            <div className="truncate text-sm font-medium">{session.name}</div>
            <div className="truncate text-xs text-muted-foreground">{session.email}</div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setBackupOpen(true)}>
            <DatabaseBackupIcon />
            Backup
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={signOut}>
            <LogOutIcon />
            Sair
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <BackupDialog open={backupOpen} onOpenChange={setBackupOpen} />
    </>
  )
}

/** Page body below the header, with the dashboard's spacing and container queries. Fills the screen's height, so a child with flex-1 can too. */
export function PageBody({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex flex-1 flex-col gap-2">
        <div className="flex flex-1 flex-col gap-4 py-4 md:gap-6 md:py-6">{children}</div>
      </div>
    </div>
  )
}
