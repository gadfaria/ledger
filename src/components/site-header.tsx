import { Fragment } from "react"
import { ChevronRightIcon } from "lucide-react"

export interface Crumb {
  label: string
  href?: string
}

/** The page's title row under the top bar. `title` is the page name or a breadcrumb trail (the last crumb is the current page); `children` are its actions. */
export function SiteHeader({ title, children }: { title: string | Crumb[]; children?: React.ReactNode }) {
  const crumbs = typeof title === "string" ? [{ label: title }] : title

  return (
    <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-2 px-4 pt-4 lg:px-6">
      <h1 className="flex min-w-0 items-center gap-1.5 text-lg font-semibold">
        {crumbs.map((crumb, i) => (
          <Fragment key={i}>
            {i > 0 && <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />}
            {crumb.href ? (
              <a href={crumb.href} className="shrink-0 text-muted-foreground hover:text-foreground">
                {crumb.label}
              </a>
            ) : (
              <span className="truncate">{crumb.label}</span>
            )}
          </Fragment>
        ))}
      </h1>
      {children && <div className="ml-auto flex shrink-0 items-center gap-2">{children}</div>}
    </header>
  )
}
