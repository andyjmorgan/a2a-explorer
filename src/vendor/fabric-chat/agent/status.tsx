// Vendored from Fabric src/frontend/src/shared/agent/status.tsx at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
import { AlertTriangle, Ban, Check, Circle, Loader2, Moon } from 'lucide-react'
import { cn } from '../lib'
import { PulseDots } from '../ui/PulseDots'
import { NODE_TONE, TONES, type Tone } from './tones'
import type { AgentNodeStatus } from './timeline'
import { isStarting } from './starting'
import type { AgentState, ConnectionStatus } from './types'

/** A one-glance status mark for an agent card or pill. */
export function AgentGlyph({ status }: { status: AgentNodeStatus }) {
  const tone = TONES[NODE_TONE[status]]
  switch (status) {
    case 'running':
      return <PulseDots className={tone.dot} />
    case 'completed':
      return (
        <Check
          className={cn('size-4 shrink-0', tone.text)}
          strokeWidth={2.5}
          aria-label="completed"
        />
      )
    case 'failed':
      return (
        <AlertTriangle
          className={cn('size-4 shrink-0', tone.text)}
          strokeWidth={2.5}
          aria-label="failed"
        />
      )
    case 'stopped':
      return (
        <Ban className={cn('size-4 shrink-0', tone.text)} strokeWidth={2.5} aria-label="stopped" />
      )
    case 'idle':
      return (
        <Moon className={cn('size-4 shrink-0', tone.text)} strokeWidth={2.5} aria-label="idle" />
      )
  }
}

/** State reason of an agent started without a prompt: connected, idle, waiting for the first message. */
export const AWAITING_PROMPT = 'awaiting_prompt'

const STATE_TONE: Record<AgentState, Tone> = {
  pending: 'neutral',
  started: 'running',
  finished: 'success',
  errored: 'danger',
}

/**
 * The agent session's state as a pill (after StatusPill); a cancel reads as "cancelled", and an
 * agent waiting for its first message as "ready".
 */
export function AgentStatusBadge({
  state,
  reason,
  className,
}: {
  state: AgentState
  reason?: string
  className?: string
}) {
  const cancelled = state === 'finished' && !!reason?.startsWith('aborted')
  const ready = state === 'finished' && reason === AWAITING_PROMPT
  // Provisioning / connecting: the agent is listed before its runtime is up.
  const starting = isStarting(state, reason)
  const tone =
    TONES[cancelled ? 'warning' : ready ? 'neutral' : starting ? 'running' : STATE_TONE[state]]
  return (
    <span
      title={reason}
      className={cn(
        'inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold',
        tone.border,
        tone.bg,
        tone.text,
        className,
      )}
    >
      {state === 'started' || starting ? (
        <Loader2 className="size-3 shrink-0 animate-spin" />
      ) : (
        <Circle className="size-1.5 shrink-0 fill-current" />
      )}
      {cancelled ? 'cancelled' : ready ? 'ready' : starting ? `${reason}…` : state}
      {reason && state !== 'started' && !cancelled && !ready && !starting && (
        <span className="truncate font-normal opacity-70">· {reason}</span>
      )}
    </span>
  )
}

/** A small dot for a connection (controller pipe or browser transport). */
export function ConnectionDot({ status }: { status: ConnectionStatus | 'open' | 'closed' }) {
  const ok = status === 'connected' || status === 'open'
  const down = status === 'disconnected' || status === 'closed'
  return (
    <span
      aria-hidden
      className={cn(
        'inline-block size-2 shrink-0 rounded-full',
        ok ? 'bg-success' : down ? 'bg-danger' : 'animate-pulse bg-warning',
      )}
    />
  )
}
