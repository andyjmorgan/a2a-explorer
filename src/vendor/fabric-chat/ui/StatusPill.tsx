// Vendored from Fabric src/frontend/src/shared/ui/StatusPill.tsx at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
import { Circle } from 'lucide-react'
import { cn } from '../lib'

export function StatusPill({ status }: { status: string }) {
  const normalized = status.toLowerCase()
  const ready = normalized === 'ready'
  const failed = normalized === 'failed'
  const warm = normalized === 'warm'
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold',
        ready && 'border-success/20 bg-success/10 text-success',
        failed && 'border-danger/20 bg-danger/10 text-danger',
        warm && 'border-info/20 bg-info/10 text-info',
        !ready && !failed && !warm && 'border-warning/20 bg-warning/10 text-warning',
      )}
    >
      <Circle className="size-1.5 fill-current" />
      {status}
    </span>
  )
}
