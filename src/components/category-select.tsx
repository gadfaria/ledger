import { categoryOptions, type CategoryId } from '@/domain/categories'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'

/** The category picker, grouped (Moradia, Alimentação…). `kind` picks spending or income categories. */
export function CategorySelect({
  id,
  value,
  onChange,
  kind = 'expense',
  size,
  disabled,
  className = 'w-full',
  'aria-label': ariaLabel,
}: {
  id?: string
  value: CategoryId
  onChange: (value: CategoryId) => void
  kind?: 'expense' | 'income'
  size?: 'sm' | 'default'
  disabled?: boolean
  className?: string
  'aria-label'?: string
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as CategoryId)} disabled={disabled}>
      <SelectTrigger id={id} size={size} className={className} aria-label={ariaLabel}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-h-80">
        {categoryOptions(kind).map(({ group, items }) => (
          <SelectGroup key={group}>
            <SelectLabel>{group}</SelectLabel>
            {items.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  )
}
