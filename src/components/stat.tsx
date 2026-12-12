import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

/** A row of figures sharing one border; pass the grid columns in `className`. */
export function StatStrip({ className, children }: { className?: string; children: React.ReactNode }) {
  return <section className={cn('mx-4 grid gap-px overflow-hidden rounded-xl border bg-border lg:mx-6', className)}>{children}</section>
}

export function Stat({
  label,
  value,
  detail,
  loading,
  tone,
  className,
}: {
  label: string
  value: string
  detail?: string
  loading: boolean
  tone?: 'up' | 'down'
  className?: string
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1 bg-card p-3 sm:p-4', className)}>
      <span className="truncate text-xs tracking-wider text-muted-foreground uppercase">{label}</span>
      {loading ? (
        <Skeleton className="h-7 w-24" />
      ) : (
        <>
          <span className={cn('truncate text-lg font-semibold tabular-nums sm:text-xl', tone === 'up' && 'text-primary', tone === 'down' && 'text-destructive')}>{value}</span>
          {detail && <span className="truncate text-xs text-muted-foreground">{detail}</span>}
        </>
      )}
    </div>
  )
}
