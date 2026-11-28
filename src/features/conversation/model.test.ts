import { describe, expect, test } from "vitest";
import type { Message, StreamResponse, Task } from "@/types/a2a";
import {
  addError,
  addPrompt,
  applyEvent,
  emptyConversation,
  fromTasks,
  isInterrupted,
  runningTask,
  streamClosed,
  type Conversation,
  type FoldContext,
  type Item,
} from "./model";

const EXT = "https://fabric.andrewmorgan.ai/a2a/extensions/progress/v1";
const ctx: FoldContext = { extensions: [EXT], now: 1000 };
const fold = (events: StreamResponse[], start: Conversation = emptyConversation()) =>
  events.reduce((c, e) => applyEvent(c, e, ctx), start);
const kinds = (c: Conversation) => c.items.map((i) => i.kind);
const of = <K extends Item["kind"]>(c: Conversation, kind: K) =>
  c.items.filter((i) => i.kind === kind) as Extract<Item, { kind: K }>[];

const user = (text: string, extra: Partial<Message> = {}): Message => ({
  messageId: `u-${text}`,
  role: "ROLE_USER",
  parts: [{ text }],
  ...extra,
});
const task = (id: string, state: Task["status"]["state"], extra: Partial<Task> = {}): Task => ({
  id,
  contextId: "ctx-1",
  status: { state },
  ...extra,
});

describe("conversation model", () => {
  test("a streamed reply: prompt, task divider, appended artifact chunks, lastChunk ends it", () => {
    let c = addPrompt(emptyConversation(), user("hi"), 1);
    c = fold(
      [
        { task: task("t1", "TASK_STATE_SUBMITTED") },
        { statusUpdate: { taskId: "t1", contextId: "ctx-1", status: { state: "TASK_STATE_WORKING" } } },
        { artifactUpdate: { taskId: "t1", contextId: "ctx-1", artifact: { artifactId: "response", parts: [{ text: "Hel" }] }, append: true } },
        { artifactUpdate: { taskId: "t1", contextId: "ctx-1", artifact: { artifactId: "response", parts: [{ text: "lo" }] }, append: true } },
      ],
      c
    );
    expect(c.contextId).toBe("ctx-1");
    expect(kinds(c)).toEqual(["prompt", "task", "reply"]);
    expect(of(c, "prompt")[0].taskId).toBe("t1");
    expect(of(c, "reply")[0]).toMatchObject({ text: "Hello", live: true });
    expect(runningTask(c)?.id).toBe("t1");

    c = fold(
      [
        { artifactUpdate: { taskId: "t1", contextId: "ctx-1", artifact: { artifactId: "response", parts: [] }, append: true, lastChunk: true } },
        { statusUpdate: { taskId: "t1", contextId: "ctx-1", status: { state: "TASK_STATE_COMPLETED" } } },
      ],
      c
    );
    expect(of(c, "reply")[0]).toMatchObject({ text: "Hello", live: false });
    expect(c.tasks.t1.state).toBe("TASK_STATE_COMPLETED");
    expect(runningTask(c)).toBeUndefined();
  });

  test("an artifact update without append replaces the text", () => {
    const c = fold([
      { artifactUpdate: { taskId: "t1", contextId: "c", artifact: { artifactId: "a", parts: [{ text: "draft" }] } } },
      { artifactUpdate: { taskId: "t1", contextId: "c", artifact: { artifactId: "a", parts: [{ text: "final" }] }, lastChunk: true } },
    ]);
    expect(of(c, "reply").map((r) => r.text)).toEqual(["final"]);
  });

  test("status messages: progress while working, the answer when completed (no duplicate)", () => {
    const c = fold([
      { statusUpdate: { taskId: "t1", contextId: "c", status: { state: "TASK_STATE_WORKING", message: { messageId: "m1", role: "ROLE_AGENT", parts: [{ text: "Searching…" }] } } } },
      { artifactUpdate: { taskId: "t1", contextId: "c", artifact: { artifactId: "a", parts: [{ text: "42" }] }, lastChunk: true } },
      { statusUpdate: { taskId: "t1", contextId: "c", status: { state: "TASK_STATE_COMPLETED", message: { messageId: "m2", role: "ROLE_AGENT", parts: [{ text: "42" }] } } } },
    ]);
    expect(of(c, "progress").map((p) => p.text)).toEqual(["Searching…"]);
    expect(of(c, "reply").map((r) => r.text)).toEqual(["42"]);
  });

  test("input-required shows the question and makes the task interrupted", () => {
    const c = fold([
      { statusUpdate: { taskId: "t1", contextId: "c", status: { state: "TASK_STATE_INPUT_REQUIRED", message: { messageId: "q", role: "ROLE_AGENT", parts: [{ text: "Which city?" }] } } } },
    ]);
    expect(of(c, "reply")[0].text).toBe("Which city?");
    expect(isInterrupted(runningTask(c)?.state)).toBe(true);
  });

  test("failed, rejected and cancelled tasks", () => {
    const c = fold([
      { statusUpdate: { taskId: "t1", contextId: "c", status: { state: "TASK_STATE_FAILED", message: { messageId: "e", role: "ROLE_AGENT", parts: [{ text: "boom" }] } } } },
      { statusUpdate: { taskId: "t2", contextId: "c", status: { state: "TASK_STATE_REJECTED" } } },
      { statusUpdate: { taskId: "t3", contextId: "c", status: { state: "TASK_STATE_CANCELED" } } },
    ]);
    expect(of(c, "error").map((e) => [e.title, e.detail])).toEqual([
      ["The task failed", "boom"],
      ["The agent rejected the task", undefined],
    ]);
    expect(of(c, "notice")[0].text).toBe("Task cancelled");
  });

  test("file and data parts become a parts item for the JSON viewer", () => {
    const c = fold([
      {
        artifactUpdate: {
          taskId: "t1",
          contextId: "c",
          artifact: { artifactId: "a", name: "result", parts: [{ text: "see data" }, { data: { x: 1 } }, { url: "https://f/x.bin", mediaType: "application/octet-stream" }] },
        },
      },
      { message: { messageId: "m", role: "ROLE_AGENT", parts: [{ raw: "AAEC", filename: "b.bin" }] } },
    ]);
    const parts = of(c, "parts");
    expect(parts[0]).toMatchObject({ label: "Artifact · result" });
    expect(parts[0].parts).toHaveLength(2);
    expect(parts[1].label).toBe("Message parts");
  });

  test("a bare message reply carries the contextId and clears the pending prompt", () => {
    let c = addPrompt(emptyConversation(), user("hi"), 1);
    c = fold([{ message: { messageId: "m", role: "ROLE_AGENT", contextId: "ctx-9", parts: [{ text: "hello" }] } }], c);
    expect(c.contextId).toBe("ctx-9");
    expect(c.pendingPrompt).toBeUndefined();
    expect(of(c, "reply")[0].text).toBe("hello");
  });

  test("Fabric extension metadata renders tool, thinking and sub-agent items", () => {
    const status = (metadata: Record<string, unknown>, text?: string): StreamResponse => ({
      statusUpdate: {
        taskId: "t1",
        contextId: "c",
        status: { state: "TASK_STATE_WORKING", ...(text ? { message: { messageId: text, role: "ROLE_AGENT", parts: [{ text }] } } : {}) },
        metadata,
      },
    });
    const c = fold([
      status({ [EXT]: { kind: "thinking", text: "Let me " } }, "thinking"),
      status({ [EXT]: { kind: "thinking", text: "look." } }),
      status({ [EXT]: { kind: "toolUse", id: "tu1", name: "mcp__search__web", input: { q: "a2a" } } }, "calling search"),
      status({ [EXT]: { kind: "toolResult", id: "tu1", content: "3 hits" } }),
      status({ [EXT]: { events: [{ kind: "agentSpawn", name: "researcher", status: "running" }, { kind: "agentStatus", member: "researcher", status: "done" }] } }),
      status({ "urn:other": { kind: "thinking", text: "ignored: not declared" } }, "plain"),
    ]);
    expect(of(c, "thinking").map((t) => t.text)).toEqual(["Let me look."]);
    expect(of(c, "tool")[0]).toMatchObject({ name: "mcp__search__web", input: { q: "a2a" }, result: { content: "3 hits", isError: false } });
    expect(of(c, "agent")[0]).toMatchObject({ name: "researcher", status: "done" });
    // With an extension payload, the plain status text is not repeated as a progress line.
    expect(of(c, "progress").map((p) => p.text)).toEqual(["plain"]);
  });

  test("a task snapshot (GetTask/ListTasks) rebuilds prompt, artifacts and state", () => {
    const t = task("t1", "TASK_STATE_COMPLETED", {
      history: [user("what is 6x7?"), { messageId: "a", role: "ROLE_AGENT", parts: [{ text: "thinking" }] }],
      artifacts: [{ artifactId: "r", parts: [{ text: "42" }] }],
      status: { state: "TASK_STATE_COMPLETED", timestamp: "2026-11-28T10:00:00Z" },
    });
    const c = fromTasks("ctx-1", [t], ctx);
    expect(kinds(c)).toEqual(["prompt", "task", "reply"]);
    expect(of(c, "reply")[0]).toMatchObject({ text: "42", live: false });
  });

  test("a completed task with only history uses the last agent message as the answer", () => {
    const t = task("t1", "TASK_STATE_COMPLETED", {
      history: [user("hi"), { messageId: "a1", role: "ROLE_AGENT", parts: [{ text: "hello!" }] }],
    });
    const c = fold([{ task: t }]);
    expect(of(c, "reply")[0].text).toBe("hello!");
  });

  test("fromTasks orders tasks by status timestamp", () => {
    const a = task("a", "TASK_STATE_COMPLETED", { status: { state: "TASK_STATE_COMPLETED", timestamp: "2026-11-28T10:05:00Z" } });
    const b = task("b", "TASK_STATE_WORKING", { status: { state: "TASK_STATE_WORKING", timestamp: "2026-11-28T10:00:00Z" } });
    expect(fromTasks("ctx", [a, b], ctx).taskOrder).toEqual(["b", "a"]);
  });

  test("streamClosed settles live items and the pending prompt", () => {
    let c = addPrompt(emptyConversation(), user("x"), 1);
    c = fold([{ artifactUpdate: { taskId: "t1", contextId: "c", artifact: { artifactId: "a", parts: [{ text: "partial" }] }, append: true } }], c);
    c = streamClosed(c, "t1");
    expect(of(c, "reply")[0].live).toBe(false);
    expect(streamClosed(addPrompt(emptyConversation(), user("y")), undefined).pendingPrompt).toBeUndefined();
  });

  test("errors carry actions", () => {
    const c = addError(emptyConversation(), { title: "busy", actions: [{ kind: "newConversation" }] }, 5);
    expect(of(c, "error")[0]).toMatchObject({ title: "busy", actions: [{ kind: "newConversation" }] });
  });

  test("a user message in a stream (echo) is not duplicated", () => {
    let c = addPrompt(emptyConversation(), user("hi"), 1);
    c = fold([{ message: user("hi") }], c);
    expect(of(c, "prompt")).toHaveLength(1);
  });

  test("a bare message reply with an unknown taskId opens no task", () => {
    const c = fold([{ message: { messageId: "m", role: "agent", taskId: "t-x", contextId: "c", parts: [{ text: "hi" }] } }]);
    expect(c.taskOrder).toEqual([]);
    expect(kinds(c)).toEqual(["reply"]);
  });
});
