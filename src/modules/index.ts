import type { ComponentType } from 'react'
import { CreditCardIcon, ListIcon, RepeatIcon, type LucideIcon } from 'lucide-react'
import { expenses } from './expenses'
import { finance } from './finance'

export interface ModuleScreenProps {
  /** Route segments after the module id: #/expenses/cards → ['cards'] */
  path: string[]
}

export interface AppModule {
  /** URL slug (#/<id>) and collection file name (data/<id>.json). */
  id: string
  name: string
  icon: LucideIcon
  Screen: ComponentType<ModuleScreenProps>
}

/**
 * Every area of the app, in sidebar order; the first one is the landing page.
 * To add one, create src/modules/<id>/ and register it here.
 */
export const MODULES: AppModule[] = [finance, expenses]

/** A page inside a module, shown in search and named in backups when it keeps its own collection file. */
export interface SubPage {
  name: string
  href: string
  icon: LucideIcon
  /** Its own data/<collection>.json, named in backups (none when it reads another module's file) */
  collection?: string
}

export const SUB_PAGES: SubPage[] = [
  { name: 'Cartões', href: '#/expenses/cards', icon: CreditCardIcon },
  { name: 'Assinaturas', href: '#/expenses/subscriptions', icon: RepeatIcon, collection: 'subscriptions' },
  { name: 'Contas a pagar', href: '#/expenses/list', icon: ListIcon },
]
