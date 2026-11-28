// Vendored from Fabric src/frontend/src/shared/agent/ToolCard.tsx at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
import { Check, CircleX, Clock, Wrench } from 'lucide-react'
import type { Heartbeat } from './ShellCommandCard'
import { elapsedMs, formatElapsed, useNow } from './shellTime'
import { cn } from '../lib'
import { PulseDots } from '../ui/PulseDots'
import { CardSummary, PayloadSection } from './CardParts'
import { formatDuration, splitMcpTool } from './format'
import { TONES } from './tones'
import type { Payload } from './types'

export interface ToolCardProps {
  /** The tool name as called, e.g. `Read` or `mcp__planets__lookup_planet`. */
  name: string
  input: Payload
  /** Absent while the call is in flight. */
  result?: { content: string; isError: boolean }
  /**
   * The block's coordinates in the trajectory, so the response can be commented on as its
   * own field (`output`) while the card is the call (`input`).
   */
  anchor?: { seq: number; block: number }
  durationMs?: number
  /** The latest heartbeat while it runs (Claude `tool_progress`): shown as elapsed time. */
  heartbeat?: Heartbeat
  defaultOpen?: boolean
}

/**
 * One tool call: tinted by status (violet in flight, emerald done, red failed),
 * collapsed to a one-line summary with the arguments previewed; opens to the
 * request and the response.
 */
export function ToolCard({
  name,
  input,
  result,
  durationMs,
  heartbeat,
  defaultOpen,
  anchor,
}: ToolCardProps) {
  const running = !result
  const now = useNow(running && !!heartbeat)
  const elapsed = running && heartbeat ? elapsedMs(now, undefined, heartbeat) : undefined
  const tone = TONES[running ? 'thinking' : result.isError ? 'danger' : 'success']
  const mcp = splitMcpTool(name)
  const args = JSON.stringify(input ?? {})
  const status = running ? 'running' : result.isError ? 'failed' : 'succeeded'
  return (
    <details
      open={defaultOpen}
      data-testid="tool-card"
      data-status={status}
      className={cn(
        'group block-in my-1.5 overflow-hidden rounded-xl border text-xs',
        tone.border,
        tone.bg,
      )}
    >
      <CardSummary className={tone.text}>
        {running ? (
          <Wrench className="size-3.5 shrink-0" aria-label="running" />
        ) : result.isError ? (
          <CircleX className="size-3.5 shrink-0" aria-label="failed" />
        ) : (
          <Check className="size-3.5 shrink-0" strokeWidth={2.5} aria-label="succeeded" />
        )}
        <span className="shrink-0 font-mono text-[var(--foreground)]">
          {mcp ? (
            <>
              <span className="text-[var(--muted-foreground)]">{mcp.server} · </span>
              {mcp.tool}
            </>
          ) : (
            name
          )}
        </span>
        {running && <PulseDots className={tone.dot} />}
        {elapsed !== undefined && (
          <span
            className="flex shrink-0 items-center gap-1 text-[var(--muted-foreground)] tabular-nums"
            data-testid="tool-heartbeat"
            title="Elapsed, from the tool's heartbeat"
          >
            <Clock className="size-3" />
            {formatElapsed(elapsed)}
          </span>
        )}
        {!running && durationMs !== undefined && (
          <span className="flex shrink-0 items-center gap-1 text-[var(--muted-foreground)]">
            <Clock className="size-3" />
            {formatDuration(durationMs)}
          </span>
        )}
        {args !== '{}' && (
          <span className="ml-auto min-w-0 truncate font-mono text-[var(--muted-foreground)] opacity-70">
            {args.slice(0, 80)}
          </span>
        )}
      </CardSummary>
      <div className="divide-y divide-[var(--border)] border-t border-[var(--border)] text-[var(--foreground)]">
        {args !== '{}' && <PayloadSection label="Request" raw={JSON.stringify(input, null, 2)} />}
        {result && (
          <div
            data-seq={anchor?.seq}
            data-block={anchor?.block}
            data-field={anchor ? 'output' : undefined}
          >
            <PayloadSection
              label={result.isError ? 'Error' : 'Response'}
              raw={result.content}
              tall
            />
          </div>
        )}
        {running && args === '{}' && (
          <p className="px-3 py-2 text-[var(--muted-foreground)]">Waiting for the result…</p>
        )}
      </div>
    </details>
  )
}
