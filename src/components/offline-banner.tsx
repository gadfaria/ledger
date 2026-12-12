import { FlaskConicalIcon, WifiOffIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { MOCK } from "@/mock/enabled"
import { resetMockDrive } from "@/mock/mock-drive"
import { useOnline } from "@/hooks/use-online"

/** The app shell works offline, but the data lives on Drive: say so instead of failing silently. */
export function OfflineBanner() {
  const online = useOnline()
  if (online) return null
  return (
    <div className="flex items-center gap-2 border-b bg-muted px-4 py-2 text-sm text-muted-foreground lg:px-6">
      <WifiOffIcon className="size-4 shrink-0" />
      Sem conexão. Os dados ficam no Google Drive e voltam a carregar quando a internet voltar.
    </div>
  )
}

/** Demo mode: makes clear the data is fake and lets it be reset to the examples. */
export function MockBanner() {
  if (!MOCK) return null
  return (
    <div className="flex items-center gap-2 border-b bg-amber-50 px-4 py-2 text-sm text-amber-900 lg:px-6 dark:bg-amber-950 dark:text-amber-100">
      <FlaskConicalIcon className="size-4 shrink-0" />
      <span>Modo demonstração: dados de exemplo, salvos só neste navegador.</span>
      <Button
        variant="ghost"
        size="sm"
        className="ml-auto h-7"
        onClick={() => {
          resetMockDrive()
          window.location.reload()
        }}
      >
        Restaurar exemplos
      </Button>
    </div>
  )
}
