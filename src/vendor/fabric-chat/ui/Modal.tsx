// Vendored from Fabric src/frontend/src/shared/ui/Modal.tsx at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
import { useEffect, type FormEvent, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '../lib'
import { Button } from './Button'

/**
 * A centred dialog as a form (after the Launch-a-sandbox dialog): title bar, scrolling body,
 * footer actions. Escape and the backdrop close it.
 */
export function Modal({
  title,
  description,
  onClose,
  onSubmit,
  footer,
  children,
  className,
}: {
  title: string
  description?: ReactNode
  onClose: () => void
  onSubmit?: () => void
  footer?: ReactNode
  children: ReactNode
  className?: string
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <button
        type="button"
        aria-label="Close dialog"
        className="absolute inset-0 bg-black/75"
        onClick={onClose}
      />
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'relative flex max-h-[calc(var(--app-height,100dvh)-2rem)] w-full max-w-lg flex-col rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-2xl',
          className,
        )}
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          onSubmit?.()
        }}
      >
        <div className="flex items-center justify-between gap-4 border-b border-[var(--border)] p-6">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold">{title}</h2>
            {description && (
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">{description}</p>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            className="size-9 shrink-0 px-0"
            aria-label="Close"
            onClick={onClose}
          >
            <X className="size-5" />
          </Button>
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6">{children}</div>
        {footer && (
          <div className="flex justify-end gap-3 border-t border-[var(--border)] p-6">{footer}</div>
        )}
      </form>
    </div>
  )
}
