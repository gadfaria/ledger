import { lazy } from 'react'
import { HouseIcon } from 'lucide-react'
import type { AppModule } from '..'

export const overview: AppModule = {
  id: 'overview',
  name: 'Início',
  icon: HouseIcon,
  Screen: lazy(() => import('./OverviewScreen').then((m) => ({ default: m.OverviewScreen }))),
}
