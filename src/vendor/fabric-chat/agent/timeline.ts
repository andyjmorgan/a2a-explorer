// A2A UI shim, not from Fabric. Fabric's agent/timeline.ts folds its runtime's event stream
// into a timeline; the A2A UI folds A2A stream events instead (src/features/conversation), so
// only the type the vendored status/tones files import is defined here.
// scripts/sync-fabric-chat.sh leaves this file alone.

/** A node's status glyph (Fabric's AgentNodeStatus). */
export type AgentNodeStatus = 'running' | 'completed' | 'failed' | 'stopped' | 'idle'
