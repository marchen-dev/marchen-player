import { Input } from '@renderer/components/ui/input'
import { Search, X } from 'lucide-react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

interface DialogSearchProps {
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
}

export function DialogSearch({ label, placeholder, value, onChange }: DialogSearchProps) {
  const { t } = useTranslation('common')
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div className="relative min-w-0 shrink-0">
      <Search
        aria-hidden
        className="text-foreground/65 pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2"
      />
      <Input
        ref={ref}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="rounded-xl px-10 [&::-webkit-search-cancel-button]:appearance-none"
      />
      {value && (
        <button
          type="button"
          aria-label={t('action.clear')}
          className="text-foreground/65 hover:bg-foreground/10 hover:text-foreground absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded-full"
          onClick={() => {
            onChange('')
            ref.current?.focus()
          }}
        >
          <X aria-hidden className="size-4" />
        </button>
      )}
    </div>
  )
}
