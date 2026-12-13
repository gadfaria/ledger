import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { accountName, isCard, isClosed, type Account } from './types'

interface AccountSelectProps {
  id?: string
  /** An account id, or `emptyValue` */
  value: string
  onChange: (value: string) => void
  accounts: Account[]
  /** The first option, for no account (or every account, in a filter) */
  emptyValue: string
  emptyLabel: string
  /** Lists closed accounts too, as a filter does; otherwise only the selected one shows */
  withClosed?: boolean
  className?: string
  'aria-label'?: string
}

/** Picks a card or a bank account, in two groups; closed ones in a third. */
export function AccountSelect({ id, value, onChange, accounts, emptyValue, emptyLabel, withClosed, className = 'w-full', ...props }: AccountSelectProps) {
  const open = accounts.filter((a) => !isClosed(a))
  const groups = [
    { label: 'Cartões', items: open.filter(isCard) },
    { label: 'Contas', items: open.filter((a) => !isCard(a)) },
    { label: 'Encerradas', items: accounts.filter((a) => isClosed(a) && (withClosed || a.id === value)) },
  ].filter((g) => g.items.length > 0)

  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className={className} aria-label={props['aria-label']}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={emptyValue}>{emptyLabel}</SelectItem>
        {groups.map((group) => (
          <SelectGroup key={group.label}>
            <SelectLabel>{group.label}</SelectLabel>
            {group.items.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                {accountName(a)}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  )
}
