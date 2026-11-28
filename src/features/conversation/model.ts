// The conversation as the chat renders it: A2A messages, tasks and stream events folded into an
// ordered list of items (prompts, replies, progress, tool and thinking cards, raw parts).
//
// A2A → timeline:
//   artifactUpdate text      → the streaming reply (one per task + artifact); `append` concatenates,
//                              otherwise replaces; `lastChunk` ends the stream.
//   statusUpdate message     → a progress line while the task runs; the reply when the task
//                              completes or asks for input; the error when it fails.
//   statusUpdate metadata    → tool, thinking and sub-agent cards when it carries a payload under
//                              one of the card's declared extension URIs (see fabric.ts).
//   task state               → the task's pill (tasks map), shown on the task's divider.
//   file and data parts      → a JSON viewer.
import {
  TERMINAL_TASK_STATES,
  isUserRole,
  type Artifact,
  type Message,
  type Part,
  type StreamResponse,
  type Task,
  type TaskState,
  type TaskStatusUpdateEvent,
} from "@/types/a2a";
import { readProgress, type ProgressEvent } from "./fabric";

export type Item =
  | { kind: "prompt"; key: string; at: number; text: string; taskId?: string }
  | { kind: "reply"; key: string; at: number; taskId?: string; text: string; live: boolean }
  | { kind: "progress"; key: string; at: number; taskId: string; text: string }
  | {
      kind: "tool";
      key: string;
      at: number;
      taskId: string;
      name: string;
      input: Record<string, unknown>;
      result?: { content: string; isError: boolean };
      endedAt?: number;
    }
  | { kind: "thinking"; key: string; at: number; taskId: string; text: string; live: boolean }
  | { kind: "agent"; key: string; at: number; taskId: string; name: string; status?: string; text?: string }
  | { kind: "parts"; key: string; at: number; taskId?: string; label: string; parts: Part[] }
  | { kind: "task"; key: string; at: number; taskId: string }
  | { kind: "notice"; key: string; at: number; text: string }
  | {
      kind: "error";
      key: string;
      at: number;
      taskId?: string;
      title: string;
      detail?: string;
      /** Shown as buttons under the error. */
      actions?: ErrorAction[];
    };

export type ErrorAction =
  | { kind: "sendToTask"; taskId: string; text: string }
  | { kind: "cancelTask"; taskId: string }
  | { kind: "newConversation" };

export interface TaskInfo {
  id: string;
  contextId?: string;
  state: TaskState;
  /** ms epoch of the last event or snapshot seen for it. */
  updatedAt: number;
  /** The status message text, when the agent gave one. */
  statusText?: string;
}

export interface Conversation {
  /** Absent until the agent assigns one: a new conversation sends no contextId. */
  contextId?: string;
  items: Item[];
  tasks: Record<string, TaskInfo>;
  /** Task ids in the order they were first seen. */
  taskOrder: string[];
  /** The prompt waiting for its task id (the next task event claims it). */
  pendingPrompt?: string;
}

export const emptyConversation = (contextId?: string): Conversation => ({
  contextId,
  items: [],
  tasks: {},
  taskOrder: [],
});

/** What the fold needs to know about the agent. */
export interface FoldContext {
  /** Extension URIs the card declares (`capabilities.extensions[].uri`). */
  extensions: readonly string[];
  now?: number;
}

export const isTerminal = (state: TaskState | undefined) =>
  !!state && TERMINAL_TASK_STATES.has(state);

/** Waiting on the client: the next message continues the same task. */
export const isInterrupted = (state: TaskState | undefined) =>
  state === "TASK_STATE_INPUT_REQUIRED" || state === "TASK_STATE_AUTH_REQUIRED";

/**
 * A long id for display: its tail. Many ids are UUIDv7 or time-prefixed, so their heads repeat
 * across a conversation; the tail is what tells them apart.
 */
export function shortId(id: string, keep = 8): string {
  return id.length <= keep + 1 ? id : `…${id.slice(-keep)}`;
}

export function textOf(parts: readonly Part[] | undefined): string {
  return (parts ?? []).map((p) => p.text ?? "").join("");
}

const otherParts = (parts: readonly Part[] | undefined): Part[] =>
  (parts ?? []).filter((p) => p.text == null);

/** The running task of the conversation (one at a time for Fabric), if any. */
export function runningTask(conversation: Conversation): TaskInfo | undefined {
  for (let i = conversation.taskOrder.length - 1; i >= 0; i--) {
    const task = conversation.tasks[conversation.taskOrder[i]];
    if (task && !isTerminal(task.state)) return task;
  }
  return undefined;
}

// ---- small immutable helpers ------------------------------------------------------------

function upsert(items: Item[], item: Item): Item[] {
  const i = items.findIndex((x) => x.key === item.key);
  if (i === -1) return [...items, item];
  const copy = items.slice();
  copy[i] = item;
  return copy;
}

function find<K extends Item["kind"]>(items: Item[], key: string, kind: K) {
  return items.find((x) => x.key === key && x.kind === kind) as Extract<Item, { kind: K }> | undefined;
}

function touchTask(
  c: Conversation,
  taskId: string,
  patch: Partial<TaskInfo>,
  now: number
): Conversation {
  const existing = c.tasks[taskId];
  const task: TaskInfo = {
    ...(existing ?? { id: taskId, state: "TASK_STATE_SUBMITTED" as TaskState }),
    ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
    updatedAt: now,
  };
  let items = c.items;
  let taskOrder = c.taskOrder;
  let pendingPrompt = c.pendingPrompt;
  if (!existing) {
    taskOrder = [...taskOrder, taskId];
    // The divider goes right after the prompt that started the task.
    const divider: Item = { kind: "task", key: `task:${taskId}`, at: now, taskId };
    const promptIndex = pendingPrompt ? items.findIndex((x) => x.key === pendingPrompt) : -1;
    if (promptIndex >= 0) {
      items = items.slice();
      items[promptIndex] = { ...(items[promptIndex] as Extract<Item, { kind: "prompt" }>), taskId };
      items.splice(promptIndex + 1, 0, divider);
      pendingPrompt = undefined;
    } else {
      items = [...items, divider];
    }
  }
  return {
    ...c,
    contextId: c.contextId ?? patch.contextId,
    tasks: { ...c.tasks, [taskId]: task },
    taskOrder,
    items,
    pendingPrompt,
  };
}

/** Ends everything still streaming for a task (its stream closed or it reached a terminal state). */
function settle(items: Item[], taskId: string): Item[] {
  return items.map((x) =>
    (x.kind === "reply" || x.kind === "thinking") && x.live && x.taskId === taskId
      ? { ...x, live: false }
      : x
  );
}

// ---- the fold ---------------------------------------------------------------------------

export function addPrompt(c: Conversation, message: Message, now = Date.now()): Conversation {
  const key = `prompt:${message.messageId}`;
  return {
    ...c,
    items: [
      ...c.items,
      { kind: "prompt", key, at: now, text: textOf(message.parts), taskId: message.taskId },
    ],
    pendingPrompt: message.taskId ? c.pendingPrompt : key,
  };
}

export function addError(
  c: Conversation,
  error: Omit<Extract<Item, { kind: "error" }>, "kind" | "key" | "at">,
  now = Date.now()
): Conversation {
  return {
    ...c,
    pendingPrompt: undefined,
    items: [...c.items, { kind: "error", key: `error:${now}:${c.items.length}`, at: now, ...error }],
  };
}

export function addNotice(c: Conversation, text: string, now = Date.now()): Conversation {
  return { ...c, items: [...c.items, { kind: "notice", key: `notice:${now}:${c.items.length}`, at: now, text }] };
}

/** An agent message (a reply outside any task, or a task's history entry). */
export function applyMessage(c: Conversation, message: Message, now = Date.now()): Conversation {
  if (isUserRole(message.role)) {
    if (c.items.some((x) => x.key === `prompt:${message.messageId}`)) return c;
    return addPrompt(c, message, now);
  }
  let next: Conversation = { ...c, contextId: c.contextId ?? message.contextId };
  // A bare Message reply ends the exchange. Its taskId (some agents set one) only refers to a
  // task we already track; it does not open a new one, which would sit at "submitted" forever.
  if (message.taskId && c.tasks[message.taskId]) next = touchTask(next, message.taskId, { contextId: message.contextId }, now);
  else next = { ...next, pendingPrompt: undefined };
  const text = textOf(message.parts);
  if (text) {
    next = {
      ...next,
      items: upsert(next.items, {
        kind: "reply",
        key: `msg:${message.messageId}`,
        at: now,
        taskId: message.taskId,
        text,
        live: false,
      }),
    };
  }
  const rest = otherParts(message.parts);
  if (rest.length) {
    next = {
      ...next,
      items: upsert(next.items, {
        kind: "parts",
        key: `msgparts:${message.messageId}`,
        at: now,
        taskId: message.taskId,
        label: "Message parts",
        parts: rest,
      }),
    };
  }
  return next;
}

function applyArtifact(
  c: Conversation,
  taskId: string,
  artifact: Artifact,
  append: boolean,
  lastChunk: boolean,
  now: number
): Conversation {
  const key = `art:${taskId}:${artifact.artifactId}`;
  const text = textOf(artifact.parts);
  let items = c.items;
  if (text || find(items, key, "reply")) {
    const existing = find(items, key, "reply");
    items = upsert(items, {
      kind: "reply",
      key,
      at: existing?.at ?? now,
      taskId,
      text: append && existing ? existing.text + text : text,
      live: !lastChunk,
    });
  }
  const rest = otherParts(artifact.parts);
  if (rest.length) {
    const partsKey = `artparts:${taskId}:${artifact.artifactId}`;
    const existing = find(items, partsKey, "parts");
    items = upsert(items, {
      kind: "parts",
      key: partsKey,
      at: existing?.at ?? now,
      taskId,
      label: artifact.name ? `Artifact · ${artifact.name}` : "Artifact",
      parts: append && existing ? [...existing.parts, ...rest] : rest,
    });
  }
  return { ...c, items };
}

function hasReplyText(items: Item[], taskId: string, text: string) {
  return items.some((x) => x.kind === "reply" && x.taskId === taskId && x.text.trim() === text.trim());
}

function applyProgress(c: Conversation, taskId: string, events: ProgressEvent[], now: number): Conversation {
  let items = c.items;
  for (const ev of events) {
    switch (ev.kind) {
      case "toolUse": {
        const key = `tool:${taskId}:${ev.id}`;
        const existing = find(items, key, "tool");
        items = upsert(items, {
          kind: "tool",
          key,
          at: existing?.at ?? now,
          taskId,
          name: ev.name,
          input: ev.input ?? existing?.input ?? {},
          result: existing?.result,
        });
        break;
      }
      case "toolResult": {
        const key = `tool:${taskId}:${ev.id}`;
        const existing = find(items, key, "tool");
        items = upsert(items, {
          kind: "tool",
          key,
          at: existing?.at ?? now,
          taskId,
          name: existing?.name ?? ev.name ?? "tool",
          input: existing?.input ?? {},
          result: { content: ev.content, isError: ev.isError },
          endedAt: now,
        });
        break;
      }
      case "thinking": {
        // Thinking streams: extend the task's live thinking card, or open a new one.
        const live = [...items].reverse().find(
          (x) => x.kind === "thinking" && x.taskId === taskId && x.live
        ) as Extract<Item, { kind: "thinking" }> | undefined;
        const last = items[items.length - 1];
        if (live && last?.key === live.key) {
          items = upsert(items, { ...live, text: live.text + ev.text, live: !ev.done });
        } else {
          items = items.map((x) => (x.kind === "thinking" && x.taskId === taskId ? { ...x, live: false } : x));
          items = [
            ...items,
            { kind: "thinking", key: `thinking:${taskId}:${items.length}:${now}`, at: now, taskId, text: ev.text, live: !ev.done },
          ];
        }
        break;
      }
      case "agent": {
        const key = `agent:${taskId}:${ev.name}`;
        const existing = find(items, key, "agent");
        items = upsert(items, {
          kind: "agent",
          key,
          at: existing?.at ?? now,
          taskId,
          name: ev.name,
          status: ev.status ?? existing?.status,
          text: ev.text ?? existing?.text,
        });
        break;
      }
      case "note":
        items = [...items, { kind: "progress", key: `progress:${taskId}:${items.length}:${now}`, at: now, taskId, text: ev.text }];
        break;
    }
  }
  return { ...c, items };
}

function applyStatus(
  c: Conversation,
  update: Pick<TaskStatusUpdateEvent, "taskId" | "contextId" | "status" | "metadata">,
  ctx: FoldContext,
  now: number
): Conversation {
  const { taskId, status } = update;
  const text = textOf(status.message?.parts);
  let next = touchTask(c, taskId, { contextId: update.contextId, state: status.state, statusText: text }, now);

  const progress = readProgress(update.metadata, ctx.extensions);
  if (progress.length) next = applyProgress(next, taskId, progress, now);

  const state = status.state;
  if (state === "TASK_STATE_FAILED" || state === "TASK_STATE_REJECTED") {
    next = addError(next, {
      taskId,
      title: state === "TASK_STATE_FAILED" ? "The task failed" : "The agent rejected the task",
      detail: text || undefined,
    }, now);
  } else if (state === "TASK_STATE_CANCELED") {
    next = addNotice(next, "Task cancelled", now);
  } else if (text && (state === "TASK_STATE_COMPLETED" || isInterrupted(state))) {
    // The answer (or the agent's question) often travels as the final status message.
    if (!hasReplyText(next.items, taskId, text)) {
      const key = `status:${taskId}:${status.message?.messageId ?? now}`;
      next = { ...next, items: upsert(next.items, { kind: "reply", key, at: now, taskId, text, live: false }) };
    }
  } else if (text && !progress.length) {
    next = { ...next, items: [...next.items, { kind: "progress", key: `progress:${taskId}:${next.items.length}:${now}`, at: now, taskId, text }] };
  }
  const rest = otherParts(status.message?.parts);
  if (rest.length) {
    next = {
      ...next,
      items: upsert(next.items, {
        kind: "parts",
        key: `statusparts:${taskId}:${status.message?.messageId ?? now}`,
        at: now,
        taskId,
        label: "Status parts",
        parts: rest,
      }),
    };
  }
  if (isTerminal(state)) next = { ...next, items: settle(next.items, taskId) };
  return next;
}

/** A task snapshot: from a send, GetTask, ListTasks, or the first event of a stream. */
export function applyTask(c: Conversation, task: Task, ctx: FoldContext, now = Date.now()): Conversation {
  let next = c;
  // A task seen for the first time (a restore): its first user message is the prompt, placed
  // before the task's divider.
  if (!c.tasks[task.id]) {
    const prompt = (task.history ?? []).find((m) => isUserRole(m.role));
    if (prompt && !c.items.some((x) => x.key === `prompt:${prompt.messageId}`)) {
      next = addPrompt(next, { ...prompt, taskId: undefined }, now);
    }
  }
  next = touchTask(next, task.id, { contextId: task.contextId, state: task.status.state }, now);
  for (const artifact of task.artifacts ?? []) {
    next = applyArtifact(next, task.id, artifact, false, true, now);
  }
  next = applyStatus(next, { taskId: task.id, contextId: task.contextId, status: task.status, metadata: task.metadata }, ctx, now);
  // A completed task with no artifacts and no status message: the answer is the last agent message.
  if (task.status.state === "TASK_STATE_COMPLETED" && !next.items.some((x) => x.kind === "reply" && x.taskId === task.id)) {
    const answer = [...(task.history ?? [])].reverse().find((m) => !isUserRole(m.role));
    if (answer) next = applyMessage(next, { ...answer, taskId: task.id }, now);
  }
  return next;
}

/** Folds one stream event (or a unary response, which has the same shape). */
export function applyEvent(c: Conversation, event: StreamResponse, ctx: FoldContext): Conversation {
  const now = ctx.now ?? Date.now();
  if (event.task) return applyTask(c, event.task, ctx, now);
  if (event.message) return applyMessage(c, event.message, now);
  if (event.statusUpdate) return applyStatus(c, event.statusUpdate, ctx, now);
  if (event.artifactUpdate) {
    const u = event.artifactUpdate;
    const next = touchTask(c, u.taskId, { contextId: u.contextId }, now);
    return applyArtifact(next, u.taskId, u.artifact, !!u.append, !!u.lastChunk, now);
  }
  return c;
}

/** The stream for a task closed: nothing of it is live any more. */
export function streamClosed(c: Conversation, taskId?: string): Conversation {
  if (!taskId) return { ...c, pendingPrompt: undefined };
  return { ...c, pendingPrompt: undefined, items: settle(c.items, taskId) };
}

/** Rebuilds a conversation from its tasks (ListTasks or GetTask), oldest first. */
export function fromTasks(contextId: string, tasks: Task[], ctx: FoldContext): Conversation {
  const ordered = [...tasks].sort(
    (a, b) => Date.parse(a.status.timestamp ?? "") - Date.parse(b.status.timestamp ?? "") || 0
  );
  return ordered.reduce((c, task) => applyTask(c, task, ctx), emptyConversation(contextId));
}
