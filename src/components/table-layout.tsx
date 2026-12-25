import type { ReactNode } from 'react'
import { Search } from 'lucide-react'

export function TableToolbar({
  query,
  onQueryChange,
  placeholder,
  children,
}: {
  query: string
  onQueryChange: (value: string) => void
  placeholder: string
  children?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border bg-white px-3 py-3">
      <label className="relative min-w-[min(100%,14rem)] flex-1 sm:max-w-xs">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={placeholder}
          className="h-9 w-full border border-input bg-white pr-3 pl-9 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
        />
      </label>
      {children}
    </div>
  )
}

export function TableDetailPanel({
  title,
  subtitle,
  badge,
  children,
  actions,
}: {
  title: string
  subtitle: string
  badge?: ReactNode
  children: ReactNode
  actions?: ReactNode
}) {
  return (
    <aside className="min-w-0 self-start overflow-hidden border border-border bg-white xl:sticky xl:top-4">
      <div className="border-b border-border p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm leading-relaxed font-semibold text-foreground">{title}</h2>
            <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>
          </div>
          {badge}
        </div>
        {actions && <div className="mt-4 flex flex-wrap gap-2">{actions}</div>}
      </div>
      <dl className="divide-y divide-border">{children}</dl>
    </aside>
  )
}

export function TableDetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] items-start gap-3 bg-white px-4 py-2.5 text-xs">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium text-foreground">{children}</dd>
    </div>
  )
}
