import type { ComponentType } from 'react'
import { RepeatIcon, type LucideIcon } from 'lucide-react'
import { cards } from './cards'
import { expenses } from './expenses'
import { finance } from './finance'
import { overview } from './overview'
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
export const MODULES: AppModule[] = [overview, transactions, cards, expenses, finance]

/** A page inside a module, shown in search and named in backups when it keeps its own collection file. */
export interface SubPage {
  name: string
  href: string
  icon: LucideIcon
  /** Its own data/<collection>.json, named in backups (none when it reads another module's file) */
  collection?: string
}

export const SUB_PAGES: SubPage[] = [{ name: 'Assinaturas', href: '#/expenses/subscriptions', icon: RepeatIcon, collection: 'subscriptions' }]

/** The top bar's entries, in order: every module, with Assinaturas after Contas a pagar and Patrimônio last. */
export const NAV: { label: string; href: string }[] = [
  ...MODULES.filter((m) => m !== finance).map((m) => ({ label: m.name, href: `#/${m.id}` })),
  ...SUB_PAGES.map((p) => ({ label: p.name, href: p.href })),
  { label: finance.name, href: `#/${finance.id}` },
]
