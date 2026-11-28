// Vendored from Fabric src/frontend/src/shared/agent/CardParts.tsx at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronRight, Copy } from 'lucide-react'
import { cn } from '../lib'
import { looksLikeJson } from '../lib/json'
import { JsonViewer } from '../ui/JsonViewer'

// Pieces shared by the tool and thinking cards: a native <details> disclosure
// (keyboard and a11y for free), a copy button and a labelled payload section.

export function CardSummary({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <summary
      className={cn(
        'flex cursor-pointer list-none items-center gap-2 px-2.5 py-1.5 text-xs transition-colors select-none hover:bg-[var(--elevated)]/60 [&::-webkit-details-marker]:hidden',
        className,
      )}
    >
      <ChevronRight className="size-3 shrink-0 transition-transform group-open:rotate-90" />
      {children}
    </summary>
  )
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className="cursor-pointer text-[var(--muted-foreground)] transition hover:text-[var(--foreground)]"
      onClick={() => {
        void navigator.clipboard?.writeText(text)
        setDone(true)
        clearTimeout(timer.current)
        timer.current = setTimeout(() => setDone(false), 1500)
      }}
    >
      {done ? <Check className="size-3" /> : <Copy className="size-3" />}
    </button>
  )
}

/** A labelled payload: a JSON tree when it parses, otherwise preformatted text. */
export function PayloadSection({
  label,
  raw,
  tall,
}: {
  label: string
  raw: string
  tall?: boolean
}) {
  const parsed = looksLikeJson(raw)
  return (
    <div className="px-3 py-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold tracking-wider text-[var(--muted-foreground)] uppercase">
          {label}
        </span>
        <CopyButton text={raw} label={`Copy ${label.toLowerCase()}`} />
      </div>
      {parsed ? (
        <JsonViewer
          data={parsed}
          collapsed={2}
          className={cn('mt-1', tall ? 'max-h-72' : 'max-h-40')}
        />
      ) : (
        <pre
          className={cn(
            'mt-1 overflow-y-auto font-mono text-xs leading-relaxed break-words whitespace-pre-wrap text-[var(--muted-foreground)]',
            tall ? 'max-h-72' : 'max-h-40',
          )}
        >
          {raw}
        </pre>
      )}
    </div>
  )
}
