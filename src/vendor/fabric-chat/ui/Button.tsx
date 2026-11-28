// Vendored from Fabric src/frontend/src/shared/ui/Button.tsx at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
import type { ComponentProps } from 'react'
import { cn } from '../lib'

type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'

export function Button({
  className,
  variant = 'secondary',
  ...props
}: ComponentProps<'button'> & { variant?: Variant }) {
  return (
    <button
      className={cn(
        'inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all disabled:pointer-events-none disabled:opacity-50',
        variant === 'primary' &&
          'bg-accent text-[var(--on-accent)] shadow-sm hover:bg-accent-strong',
        variant === 'secondary' &&
          'border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-sm hover:border-accent/30 hover:bg-[var(--elevated)]',
        variant === 'outline' &&
          'border border-[var(--border)] bg-transparent text-[var(--foreground)] hover:bg-[var(--elevated)]',
        variant === 'ghost' &&
          'text-[var(--muted-foreground)] hover:bg-[var(--elevated)] hover:text-[var(--foreground)]',
        variant === 'danger' &&
          'border border-danger/20 bg-danger/10 text-danger hover:bg-danger/20',
        className,
      )}
      {...props}
    />
  )
}
