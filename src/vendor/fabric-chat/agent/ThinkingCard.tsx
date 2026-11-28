// Vendored from Fabric src/frontend/src/shared/agent/ThinkingCard.tsx at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
import { BrainCircuit } from 'lucide-react'
import { cn } from '../lib'
import { PulseDots } from '../ui/PulseDots'
import { CardSummary } from './CardParts'
import { TONES } from './tones'

/** Model reasoning: collapsed by default to a one-line preview; violet marks it at a glance. */
export function ThinkingCard({
  text,
  live,
  defaultOpen = false,
}: {
  text: string
  /** Still streaming. */
  live?: boolean
  defaultOpen?: boolean
}) {
  const tone = TONES.thinking
  const preview = text
    .trim()
    .split('\n')
    .find((line) => line.trim())
  return (
    <details
      open={defaultOpen}
      className={cn(
        'group block-in my-1.5 overflow-hidden rounded-xl border text-xs',
        tone.border,
        tone.bg,
      )}
    >
      <CardSummary className={cn('font-medium', tone.text)}>
        <BrainCircuit className="size-3.5 shrink-0" />
        {live ? 'Thinking' : 'Thought'}
        {live && <PulseDots className={tone.dot} />}
        {preview && (
          <span className="min-w-0 truncate font-normal text-[var(--muted-foreground)] group-open:hidden">
            — {preview.slice(0, 160)}
          </span>
        )}
      </CardSummary>
      <div className="border-t border-plum/10 px-3 py-2.5">
        <p className="text-xs leading-relaxed whitespace-pre-wrap text-[var(--muted-foreground)] italic">
          {text}
        </p>
      </div>
    </details>
  )
}
