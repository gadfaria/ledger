import { lazy } from 'react'
import { CreditCardIcon } from 'lucide-react'
import type { AppModule } from '..'

/** Cards are accounts (in Patrimônio's file) and their purchases are transactions: this module has no file of its own. */
export const cards: AppModule = {
  id: 'cards',
  name: 'Cartões',
  icon: CreditCardIcon,
  Screen: lazy(() => import('./CardsScreen').then((m) => ({ default: m.CardsScreen }))),
}
