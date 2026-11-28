// Vendored from Fabric src/frontend/src/shared/agent/types.ts at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
// The agent contract as the UI sees it: the SSE envelope and the JSON it carries.
// Payloads are the runtime's SDK messages serialized as-is, so they stay loosely
// typed; the timeline recognises them by shape.

export type AgentState = 'pending' | 'started' | 'finished' | 'errored'
export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected'
/** Browser <-> API transport (EventSource, or a replay). */
export type TransportStatus = 'open' | 'connecting' | 'closed'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Payload = Record<string, any>

/** The raw AgentSpec JSON. Only `agents[name].model` is read by the UI today. */
export type AgentSpec = {
  model?: string
  runtime?: string
  agents?: Record<string, { model?: string; description?: string } & Payload>
  /** The workspace the agent was started on: its device, hostname, cwd and the thread joined. */
  workspace?: {
    id: string
    name: string
    deviceId?: string | null
    hostname?: string | null
    cwd: string
    threadId?: string
  }
} & Payload

export interface AgentSnapshot {
  id: string
  name: string
  state: AgentState
  reason?: string
  connection: ConnectionStatus
  createdAt: string
  lastSequence: number
  /**
   * The room's journal: `epoch` changes when the journal is reset or the room recreated (a client
   * that caches events drops its cache then), `lastSequence` is its head.
   */
  journal?: { epoch: string; lastSequence: number }
  /** The agent's own sandbox (kind `agent`): browse, harvest and shell into it like any other. */
  sandboxId?: string
  runtime?: { provider: string; runtimeId: string; endpoint?: string }
  spec?: AgentSpec
  /** Set when a cron trigger created this agent. */
  triggerId?: string | null
  triggerName?: string | null
  /** Who owns it, as a person. */
  owner?: { id: string; name: string; picture?: string | null }
  /** True when the caller is in its room as a guest (invited), not the owner. */
  shared?: boolean
  /**
   * Set when the agent runs on one of the user's workspaces (a remote host) rather than a
   * sandbox: described from the stored spec's `workspace` block (never a secret), so a guest of
   * the room sees the host too.
   */
  workspace?: {
    id: string
    name: string
    /** The machine's hostname (the enrolled device's). */
    hostname?: string | null
    cwd?: string | null
    /** The harness the room drives on the host (the spec's `runtime`): `codex` or `claude-workspace`. */
    harness?: string | null
  }
}

export type AgentEventType =
  'state' | 'session' | 'user' | 'assistant' | 'delta' | 'task' | 'result' | 'system' | 'error'

/** One ordered, replayable event (`event: agent`, `id:` = sequence). */
export interface AgentEvent {
  sequence: number
  type: AgentEventType
  kind: string
  occurredAt: string
  /** The Agent tool call whose sub-agent produced this event. */
  parentToolUseId?: string
  /**
   * The named agent this event is about, when agents are named and outlive the call that
   * spawned them (a swarm's members). Absent for the coordinator. It is the thread's key when
   * set, ahead of `parentToolUseId`.
   */
  member?: string
  payload: Payload
}

/** The thread an event belongs to: a named member, a sub-agent run, or '' (the coordinator). */
export function threadKey(event: Pick<AgentEvent, 'member' | 'parentToolUseId'>): string {
  return event.member ?? event.parentToolUseId ?? ''
}

export interface CommandOutcome {
  commandId?: string
  accepted: boolean
  error?: string
  pending: boolean
}

/** One SSE frame as recorded: `{event, id, data}`. */
export type StreamFrame =
  | { event: 'snapshot'; id?: string | number | null; data: AgentSnapshot }
  | { event: 'agent'; id?: string | number | null; data: AgentEvent }
  /**
   * Events older than everything streamed so far (the room's `backlog`), in sequence order;
   * `more` while older ones are still being read.
   */
  | {
      event: 'backfill'
      id?: string | number | null
      data: { events: AgentEvent[]; more: boolean }
    }
  | { event: 'connection'; id?: string | number | null; data: { status: ConnectionStatus } }
  | { event: 'command'; id?: string | number | null; data: CommandOutcome }
  | { event: 'telemetry'; id?: string | number | null; data: Payload }

type StreamFrameName = StreamFrame['event']

/** Parse a recorded stream: one JSON frame per line; `data` may itself be a JSON string. */
export function parseFrames(jsonl: string): StreamFrame[] {
  const frames: StreamFrame[] = []
  for (const line of jsonl.split(/\r?\n/)) {
    if (!line.trim()) continue
    const raw = JSON.parse(line) as {
      event: StreamFrameName
      id?: string | number | null
      data: unknown
    }
    const data = typeof raw.data === 'string' ? JSON.parse(raw.data) : raw.data
    frames.push({ event: raw.event, id: raw.id, data } as StreamFrame)
  }
  return frames
}
