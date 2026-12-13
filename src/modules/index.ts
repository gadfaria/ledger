import type { ComponentType } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cards } from './cards'
import { finance } from './finance'
import { overview } from './overview'
import { recurring } from './recurring'
import { transactions } from './transactions'

export interface ModuleScreenProps {
  /** Route segments after the module id: #/cards/<id> → ['<id>'] */
  path: string[]
}

export interface AppModule {
  /** URL slug (#/<id>), and the collection file name (data/<id>.json) when it keeps one. */
  id: string
  name: string
  icon: LucideIcon
  Screen: ComponentType<ModuleScreenProps>
}

/**
 * Every area of the app; the first one is the landing page (`NAV` sets the top-bar order).
 * To add one, create src/modules/<id>/ and register it here.
 */
export const MODULES: AppModule[] = [overview, transactions, cards, recurring, finance]

/** Collection files that aren't a module's own, by the name backups show for them. */
export const COLLECTION_NAMES: Record<string, string> = { budgets: 'Orçamento' }

/** The top bar's entries, in module order. */
export const NAV: { label: string; href: string }[] = MODULES.map((m) => ({ label: m.name, href: `#/${m.id}` }))
