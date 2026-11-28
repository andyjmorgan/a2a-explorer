import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { a2aApi, type AgentConnection, type SendMessageRequestBody } from "@/lib/api";
import type { AgentCard, Message, StreamResponse, Task } from "@/types/a2a";
import { describeError, isBusyRejection } from "./errors";
import { declaredExtensions } from "./fabric";
import {
  addError,
  addNotice,
  addPrompt,
  applyEvent,
  emptyConversation,
  fromTasks,
  isInterrupted,
  isTerminal,
  runningTask,
  streamClosed,
  type Conversation,
  type ErrorAction,
  type FoldContext,
} from "./model";
import { loadConversation, saveConversation } from "./persist";

export interface RawEvent {
  at: number;
  direction: "sent" | "received";
  body: unknown;
}

export interface UseConversation {
  conversation: Conversation;
  /** A send or a subscription is streaming. */
  streaming: boolean;
  /** Restoring the stored conversation. */
  restoring: boolean;
  raw: RawEvent[];
  send: (text: string, options?: { taskId?: string }) => Promise<void>;
  cancel: (taskId: string) => Promise<void>;
  refresh: (taskId: string) => Promise<void>;
  reattach: (taskId: string) => Promise<void>;
  /** Reloads the context's task list (ListTasks) into the conversation. */
  reloadTasks: () => Promise<void>;
  newConversation: () => void;
  runAction: (action: ErrorAction) => void;
}

/**
 * One agent's conversation: sends (streamed when the card says so), task operations, and the
 * stored contextId so a closed tab can reattach to a running task.
 */
export function useConversation(
  agentId: string,
  card: AgentCard | null,
  connection: AgentConnection | null
): UseConversation {
  const extensions = useMemo(() => declaredExtensions(card), [card]);
  const ctx = useRef<FoldContext>({ extensions });
  ctx.current = { extensions };

  const [conversation, setConversation] = useState<Conversation>(() => emptyConversation());
  const [raw, setRaw] = useState<RawEvent[]>([]);
  const [streams, setStreams] = useState(0);
  const [restoring, setRestoring] = useState(false);
  const aborts = useRef(new Set<AbortController>());
  const current = useRef(conversation);
  current.current = conversation;

  const log = useCallback((direction: RawEvent["direction"], body: unknown) => {
    setRaw((prev) => [...prev.slice(-499), { at: Date.now(), direction, body }]);
  }, []);

  const apply = useCallback(
    (event: StreamResponse) => {
      log("received", event);
      setConversation((c) => applyEvent(c, event, ctx.current));
    },
    [log]
  );

  /** Runs one stream to its end; detaching (unmount, new conversation) aborts the read only. */
  const consume = useCallback(
    async (events: (signal: AbortSignal) => AsyncGenerator<StreamResponse>, taskHint?: string) => {
      const abort = new AbortController();
      aborts.current.add(abort);
      setStreams((n) => n + 1);
      let taskId = taskHint;
      try {
        for await (const event of events(abort.signal)) {
          if (abort.signal.aborted) return;
          taskId = event.task?.id ?? event.statusUpdate?.taskId ?? event.artifactUpdate?.taskId ?? taskId;
          apply(event);
        }
      } finally {
        aborts.current.delete(abort);
        setStreams((n) => n - 1);
        if (!abort.signal.aborted) setConversation((c) => streamClosed(c, taskId));
      }
    },
    [apply]
  );

  const fail = useCallback((err: unknown, text?: string) => {
    if ((err as Error)?.name === "AbortError") return;
    const friendly = describeError(err);
    setConversation((c) => {
      const running = runningTask(c);
      if (text && (isBusyRejection(friendly) || (running && friendly.status === 409))) {
        const actions: ErrorAction[] = running
          ? [
              { kind: "sendToTask", taskId: running.id, text },
              { kind: "cancelTask", taskId: running.id },
            ]
          : [{ kind: "newConversation" }];
        return addError(c, {
          title: running
            ? "A task is still running in this conversation"
            : "The agent is busy with another task in this conversation",
          detail:
            (friendly.detail ? `${friendly.detail}\n\n` : "") +
            (running
              ? "Wait for it to finish, send your message to the running task, or cancel it."
              : "Wait for it to finish, or start a new conversation."),
          taskId: running?.id,
          actions,
        });
      }
      return addError(c, {
        title: friendly.title,
        detail: [friendly.detail, friendly.code && `code: ${friendly.code}`].filter(Boolean).join("\n") || undefined,
      });
    });
  }, []);

  const send = useCallback(
    async (text: string, options: { taskId?: string } = {}) => {
      const c = current.current;
      const running = runningTask(c);
      // Continue the task only when it is waiting for us (or the caller names it, e.g. a
      // follow-up into Fabric's running turn); otherwise the message starts a new task in the
      // same context. A conversation with no contextId yet is a new one.
      const taskId = options.taskId ?? (running && isInterrupted(running.state) ? running.id : undefined);
      const message: Message = {
        messageId: crypto.randomUUID(),
        role: "ROLE_USER",
        parts: [{ text }],
        ...(c.contextId ? { contextId: c.contextId } : {}),
        ...(taskId ? { taskId } : {}),
      };
      const body: SendMessageRequestBody = { message };
      setConversation((prev) => addPrompt(prev, message));
      log("sent", body);
      try {
        if (connection?.streaming ?? card?.capabilities?.streaming) {
          await consume((signal) => a2aApi.streamMessage(agentId, body, signal), taskId);
        } else {
          const response = await a2aApi.sendMessage(agentId, { ...body, configuration: { returnImmediately: false } });
          apply(response as StreamResponse);
          setConversation((prev) => streamClosed(prev));
        }
      } catch (err) {
        fail(err, text);
      }
    },
    [agentId, apply, card, connection, consume, fail, log]
  );

  const cancel = useCallback(
    async (taskId: string) => {
      try {
        const task = await a2aApi.cancelTask(agentId, taskId);
        apply({ task });
      } catch (err) {
        fail(err);
      }
    },
    [agentId, apply, fail]
  );

  const refresh = useCallback(
    async (taskId: string) => {
      try {
        apply({ task: await a2aApi.getTask(agentId, taskId) });
      } catch (err) {
        fail(err);
      }
    },
    [agentId, apply, fail]
  );

  const reattach = useCallback(
    async (taskId: string) => {
      try {
        await consume((signal) => a2aApi.subscribe(agentId, taskId, signal), taskId);
      } catch (err) {
        // A finished task cannot be subscribed to: read it instead.
        const friendly = describeError(err);
        if (friendly.status === 409 || friendly.status === 501) await refresh(taskId);
        else fail(err);
      }
    },
    [agentId, consume, fail, refresh]
  );

  const reloadTasks = useCallback(async () => {
    const contextId = current.current.contextId;
    if (!contextId || !connection?.listTasks) return;
    try {
      const { tasks } = await a2aApi.listTasks(agentId, contextId);
      for (const task of tasks) apply({ task });
    } catch (err) {
      fail(err);
    }
  }, [agentId, apply, connection, fail]);

  const detachAll = useCallback(() => {
    for (const abort of aborts.current) abort.abort();
    aborts.current.clear();
  }, []);

  const newConversation = useCallback(() => {
    detachAll();
    setConversation(emptyConversation());
    setRaw([]);
    saveConversation(agentId, undefined, []);
  }, [agentId, detachAll]);

  const runAction = useCallback(
    (action: ErrorAction) => {
      if (action.kind === "sendToTask") void send(action.text, { taskId: action.taskId });
      else if (action.kind === "cancelTask") void cancel(action.taskId);
      else newConversation();
    },
    [cancel, newConversation, send]
  );

  // Restore this agent's stored conversation, and reattach to anything still running.
  useEffect(() => {
    detachAll();
    setConversation(emptyConversation());
    setRaw([]);
    const stored = loadConversation(agentId);
    if (!stored || !connection) return;
    let cancelled = false;
    setRestoring(true);
    (async () => {
      let tasks: Task[] = [];
      try {
        const byGetTask = async () => {
          const results = await Promise.allSettled(stored.taskIds.map((id) => a2aApi.getTask(agentId, id)));
          return results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
        };
        if (connection.listTasks) {
          try {
            tasks = (await a2aApi.listTasks(agentId, stored.contextId)).tasks;
          } catch (err) {
            // Optional in practice: an agent without ListTasks answers 501 (UnsupportedOperation).
            if (describeError(err).status !== 501) throw err;
            tasks = await byGetTask();
          }
        } else {
          tasks = await byGetTask();
        }
      } catch (err) {
        if (!cancelled) {
          const friendly = describeError(err);
          setConversation(
            addNotice(
              emptyConversation(stored.contextId),
              `Couldn't load the earlier conversation (${friendly.detail ?? friendly.title}). It may have expired; start a new one if sending fails.`
            )
          );
        }
      } finally {
        if (!cancelled) setRestoring(false);
      }
      if (cancelled || tasks.length === 0) return;
      setConversation(fromTasks(stored.contextId, tasks, ctx.current));
      for (const task of tasks) {
        if (!isTerminal(task.status.state) && !isInterrupted(task.status.state)) void reattach(task.id);
      }
    })();
    return () => {
      cancelled = true;
      detachAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restore once per agent + connection
  }, [agentId, connection]);

  // Keep the stored conversation current.
  useEffect(() => {
    if (conversation.contextId) saveConversation(agentId, conversation.contextId, conversation.taskOrder);
  }, [agentId, conversation.contextId, conversation.taskOrder]);

  return {
    conversation,
    streaming: streams > 0,
    restoring,
    raw,
    send,
    cancel,
    refresh,
    reattach,
    reloadTasks,
    newConversation,
    runAction,
  };
}
