// Remembers each agent's current conversation in this browser, so a closed tab can come back to
// it: the contextId, and the task ids seen (GetTask needs them where ListTasks is unavailable).

export interface StoredConversation {
  contextId: string;
  taskIds: string[];
  savedAt: number;
}

const key = (agentId: string) => `a2a-ui:conversation:${agentId}`;

export function loadConversation(agentId: string): StoredConversation | null {
  try {
    const raw = localStorage.getItem(key(agentId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredConversation;
    return typeof parsed?.contextId === "string" && Array.isArray(parsed.taskIds) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveConversation(agentId: string, contextId: string | undefined, taskIds: string[]) {
  try {
    if (!contextId) localStorage.removeItem(key(agentId));
    else
      localStorage.setItem(
        key(agentId),
        JSON.stringify({ contextId, taskIds: taskIds.slice(-50), savedAt: Date.now() } satisfies StoredConversation)
      );
  } catch {
    // Storage full or disabled: the conversation just won't survive a reload.
  }
}
