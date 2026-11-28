// Vendored from Fabric src/frontend/src/shared/agent/starting.ts at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
import type { AgentState } from './types'

/** The control plane's reasons for a pending agent before its runtime takes over. */
const PROVISIONING = 'provisioning'
export const CONNECTING = 'connecting'

/** The agent's sandbox is still coming up, or its runtime is being dialled: nothing to chat with yet. */
export const isStarting = (state: AgentState, reason?: string | null) =>
  state === 'pending' && (reason === PROVISIONING || reason === CONNECTING)
