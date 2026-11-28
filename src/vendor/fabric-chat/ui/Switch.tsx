// Vendored from Fabric src/frontend/src/shared/ui/Switch.tsx at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
import type { ReactNode } from 'react'
import { cn } from '../lib'

/** A labelled on/off switch row: the track on the left, any label content beside it. */
export function Switch({
  checked,
  onChange,
  disabled,
  children,
  className,
}: {
  checked: boolean
  onChange?: (checked: boolean) => void
  disabled?: boolean
  children?: ReactNode
  className?: string
}) {
  return (
    <label
      className={cn(
        'flex items-center gap-3 py-2',
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
        className,
      )}
    >
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange?.(event.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className="relative h-5 w-9 shrink-0 rounded-full border border-[var(--border)] bg-[var(--elevated)] transition-all duration-200 peer-checked:border-accent/60 peer-checked:bg-accent/25 peer-focus-visible:ring-2 peer-focus-visible:ring-accent/40 after:absolute after:top-0.5 after:left-0.5 after:size-3.5 after:rounded-full after:bg-[var(--muted-foreground)] after:transition-all after:duration-200 peer-checked:after:left-[18px] peer-checked:after:bg-accent"
      />
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  )
}
