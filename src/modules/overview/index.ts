import { lazy } from 'react'
import { LayoutDashboardIcon } from 'lucide-react'
import type { AppModule } from '..'

export const overview: AppModule = {
  id: 'overview',
  name: 'Visão geral',
  icon: LayoutDashboardIcon,
  Screen: lazy(() => import('./OverviewScreen').then((m) => ({ default: m.OverviewScreen }))),
}
