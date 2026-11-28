// A2A UI shim, not from Fabric. Fabric's ShellCommandCard (the terminal card) is not copied:
// A2A has no terminals. ToolCard and shellTime import only its Heartbeat type.
// scripts/sync-fabric-chat.sh leaves this file alone.

/** A running tool call's latest heartbeat. */
export interface Heartbeat {
  seconds: number
  /** When the heartbeat arrived (ms epoch). */
  at: number
}
