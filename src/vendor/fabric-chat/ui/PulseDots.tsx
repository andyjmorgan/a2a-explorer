// Vendored from Fabric src/frontend/src/shared/ui/PulseDots.tsx at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
import { cn } from '../lib'

/** Three bouncing dots — the inline "working" indicator for pills and cards. */
export function PulseDots({
  className = 'bg-accent',
  size = 'size-1',
}: {
  /** Colour class for the dots. */
  className?: string
  size?: string
}) {
  return (
    <span
      className="dot-bounce inline-flex shrink-0 items-center gap-[3px]"
      role="status"
      aria-label="working"
    >
      <span className={cn('rounded-full', className, size)} />
      <span className={cn('rounded-full', className, size)} />
      <span className={cn('rounded-full', className, size)} />
    </span>
  )
}
