import { lazy } from 'react'
import { RepeatIcon } from 'lucide-react'
import type { AppModule } from '..'

export const recurring: AppModule = {
  id: 'recurring',
  name: 'Recorrentes',
  icon: RepeatIcon,
  Screen: lazy(() => import('./RecurringScreen').then((m) => ({ default: m.RecurringScreen }))),
}
