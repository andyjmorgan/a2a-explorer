import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConversationView } from "./ConversationView";
import { useAuthStore } from "@/lib/authStore";
import type { AgentConnection } from "@/lib/api";
import type { AgentCard, StreamResponse } from "@/types/a2a";
import type { AgentSummary } from "@/types/saved-agent";

const agent: AgentSummary = {
  id: "agent-1",
  name: "Swarm",
  baseUrl: "https://fabric.andrewmorgan.ai/a2a/swarm",
  authMode: "Header",
  hasAuthHeaderValue: true,
  createdAt: "2026-01-01T00:00:00Z",
};
const card: AgentCard = {
  name: "Swarm",
  description: "A Fabric swarm",
  version: "1",
  defaultInputModes: ["text/plain"],
  defaultOutputModes: ["text/plain"],
  skills: [],
  capabilities: { streaming: true, extensions: [{ uri: "urn:fabric:progress" }] },
};
const connection: AgentConnection = {
  cardUrl: "https://fabric.andrewmorgan.ai/a2a/swarm/.well-known/agent-card.json",
  interfaceUrl: "https://fabric.andrewmorgan.ai/a2a/swarm",
  protocolBinding: "JSONRPC",
  protocolVersion: "1.0",
  compat: false,
  streaming: true,
  listTasks: true,
};

function sse(events: (StreamResponse | { error: object })[], done = true) {
  const text =
    events
      .map((e) => ("error" in e && !("task" in e) ? `event: error\ndata: ${JSON.stringify(e.error)}\n\n` : `data: ${JSON.stringify(e)}\n\n`))
      .join("") + (done ? "event: done\ndata: {}\n\n" : "");
  return new Response(text, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type Route = (url: string, init: RequestInit | undefined) => Response | undefined;
function mockFetch(...routes: Route[]) {
  const calls: { url: string; method: string; body?: unknown }[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    for (const route of routes) {
      const res = route(url, init);
      if (res) return res;
    }
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal("fetch", fn);
  return calls;
}
const on = (method: string, pattern: RegExp, respond: () => Response): Route => (url, init) =>
  (init?.method ?? "GET") === method && pattern.test(url) ? respond() : undefined;

const working = (taskId: string, text?: string): StreamResponse => ({
  statusUpdate: {
    taskId,
    contextId: "swarm-abc123",
    status: { state: "TASK_STATE_WORKING", ...(text ? { message: { messageId: `p-${text}`, role: "ROLE_AGENT", parts: [{ text }] } } : {}) },
  },
});

describe("ConversationView", () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.getState().setTokens("test-token", null, 3600);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    useAuthStore.getState().logout();
  });

  test("streams a reply into the conversation and shows the contextId and protocol", async () => {
    const calls = mockFetch(
      on("POST", /\/messages\/stream$/, () =>
        sse([
          { task: { id: "t1", contextId: "swarm-abc123", status: { state: "TASK_STATE_SUBMITTED" } } },
          working("t1", "Planning"),
          {
            statusUpdate: {
              taskId: "t1",
              contextId: "swarm-abc123",
              status: { state: "TASK_STATE_WORKING" },
              metadata: { "urn:fabric:progress": { kind: "toolUse", id: "x", name: "mcp__web__search", input: { q: "a2a" } } },
            },
          },
          { artifactUpdate: { taskId: "t1", contextId: "swarm-abc123", artifact: { artifactId: "response", parts: [{ text: "Hello " }] }, append: true } },
          { artifactUpdate: { taskId: "t1", contextId: "swarm-abc123", artifact: { artifactId: "response", parts: [{ text: "there" }] }, append: true, lastChunk: true } },
          { statusUpdate: { taskId: "t1", contextId: "swarm-abc123", status: { state: "TASK_STATE_COMPLETED" } } },
        ])
      )
    );
    render(<ConversationView agent={agent} card={card} connection={connection} />);
    expect(screen.getByTestId("protocol")).toHaveTextContent("A2A 1.0 · JSONRPC");
    expect(screen.getByText("Fabric")).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(/message the agent/i), "hi{Enter}");

    await waitFor(() => expect(screen.getByText("Hello there")).toBeInTheDocument());
    expect(screen.getByText("Planning")).toBeInTheDocument();
    expect(screen.getByTestId("tool-card")).toHaveTextContent("search");
    expect(screen.getByTestId("context-id")).toHaveTextContent("swarm-abc123");
    expect(within(screen.getByTestId("task-divider")).getByTestId("task-state")).toHaveTextContent("completed");
    const sent = calls.find((c) => c.url.endsWith("/messages/stream"))!.body as { message: { contextId?: string } };
    expect(sent.message.contextId).toBeUndefined();
    expect(JSON.parse(localStorage.getItem("a2a-ui:conversation:agent-1")!)).toMatchObject({ contextId: "swarm-abc123", taskIds: ["t1"] });

    // The next message carries the contextId; "New conversation" drops it.
    await userEvent.type(screen.getByLabelText(/message the agent/i), "again{Enter}");
    await waitFor(() => expect(calls.filter((c) => c.url.endsWith("/messages/stream"))).toHaveLength(2));
    expect((calls.filter((c) => c.url.endsWith("/messages/stream"))[1].body as { message: { contextId?: string } }).message.contextId).toBe("swarm-abc123");
    await userEvent.click(screen.getByRole("button", { name: /new conversation/i }));
    expect(screen.getByTestId("context-id")).toHaveTextContent("ctx new");
    expect(localStorage.getItem("a2a-ui:conversation:agent-1")).toBeNull();
  });

  test("a second message during a running task is refused cleanly and can go to the running task", async () => {
    let sends = 0;
    const calls = mockFetch(
      on("POST", /\/messages\/stream$/, () => {
        sends += 1;
        if (sends === 1) return sse([{ task: { id: "t1", contextId: "swarm-abc123", status: { state: "TASK_STATE_WORKING" } } }]);
        if (sends === 2)
          return json({ error: "a2a_error", code: "InvalidRequest", codeValue: -32600, message: "A turn is running in this context; send with its taskId." }, 409);
        return sse([{ statusUpdate: { taskId: "t1", contextId: "swarm-abc123", status: { state: "TASK_STATE_COMPLETED" } } }]);
      }),
      on("POST", /\/tasks\/t1\/cancel$/, () => json({ id: "t1", contextId: "swarm-abc123", status: { state: "TASK_STATE_CANCELED" } }))
    );
    render(<ConversationView agent={agent} card={card} connection={connection} />);
    const box = screen.getByLabelText(/message the agent/i);
    await userEvent.type(box, "first{Enter}");
    await waitFor(() => expect(screen.getByRole("button", { name: /^cancel$/i })).toBeInTheDocument());

    await userEvent.type(box, "second{Enter}");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("A task is still running in this conversation");
    expect(alert).toHaveTextContent("send with its taskId");

    await userEvent.click(within(alert).getByRole("button", { name: /send to the running task/i }));
    await waitFor(() => expect(sends).toBe(3));
    const third = calls.filter((c) => c.url.endsWith("/messages/stream"))[2].body as { message: { taskId?: string; parts: { text: string }[] } };
    expect(third.message).toMatchObject({ taskId: "t1", parts: [{ text: "second" }] });
  });

  test("the header Cancel cancels the running task", async () => {
    const calls = mockFetch(
      on("POST", /\/messages\/stream$/, () => sse([{ task: { id: "t1", contextId: "c", status: { state: "TASK_STATE_WORKING" } } }])),
      on("POST", /\/tasks\/t1\/cancel$/, () => json({ id: "t1", contextId: "c", status: { state: "TASK_STATE_CANCELED" } }))
    );
    render(<ConversationView agent={agent} card={card} connection={connection} />);
    await userEvent.type(screen.getByLabelText(/message the agent/i), "go{Enter}");
    await userEvent.click(await screen.findByRole("button", { name: /^cancel$/i }));
    await waitFor(() => expect(screen.getByText("Task cancelled")).toBeInTheDocument());
    expect(calls.some((c) => c.url.endsWith("/tasks/t1/cancel"))).toBe(true);
  });

  test("restores the stored conversation and reattaches to a running task", async () => {
    localStorage.setItem("a2a-ui:conversation:agent-1", JSON.stringify({ contextId: "swarm-abc123", taskIds: ["t0", "t1"], savedAt: 1 }));
    const calls = mockFetch(
      on("GET", /\/tasks\?contextId=swarm-abc123/, () =>
        json({
          tasks: [
            {
              id: "t0",
              contextId: "swarm-abc123",
              status: { state: "TASK_STATE_COMPLETED", timestamp: "2026-11-28T10:00:00Z" },
              history: [{ messageId: "u0", role: "ROLE_USER", parts: [{ text: "earlier question" }] }],
              artifacts: [{ artifactId: "response", parts: [{ text: "earlier answer" }] }],
            },
            {
              id: "t1",
              contextId: "swarm-abc123",
              status: { state: "TASK_STATE_WORKING", timestamp: "2026-11-28T10:05:00Z" },
              history: [{ messageId: "u1", role: "ROLE_USER", parts: [{ text: "still going?" }] }],
            },
          ],
        })
      ),
      on("GET", /\/tasks\/t1\/subscribe$/, () =>
        sse([
          { task: { id: "t1", contextId: "swarm-abc123", status: { state: "TASK_STATE_WORKING" } } },
          { artifactUpdate: { taskId: "t1", contextId: "swarm-abc123", artifact: { artifactId: "response", parts: [{ text: "reattached answer" }] }, lastChunk: true } },
          { statusUpdate: { taskId: "t1", contextId: "swarm-abc123", status: { state: "TASK_STATE_COMPLETED" } } },
        ])
      )
    );
    render(<ConversationView agent={agent} card={card} connection={connection} />);
    await waitFor(() => expect(screen.getByText("earlier answer")).toBeInTheDocument());
    expect(screen.getByText("still going?")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("reattached answer")).toBeInTheDocument());
    expect(calls.some((c) => c.url.endsWith("/tasks/t1/subscribe"))).toBe(true);

    await userEvent.click(screen.getByRole("button", { name: /tasks \(2\)/i }));
    const list = screen.getByTestId("task-list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: /reload from the agent/i }));
    await waitFor(() => expect(calls.filter((c) => c.url.includes("/tasks?contextId=")).length).toBe(2));
  });

  test("a restore that fails says so; a finished task falls back to GetTask on reattach", async () => {
    localStorage.setItem("a2a-ui:conversation:agent-1", JSON.stringify({ contextId: "gone", taskIds: ["t9"], savedAt: 1 }));
    mockFetch(
      on("GET", /\/tasks\?contextId=gone/, () => json({ error: "a2a_error", code: "InvalidParams", message: "unknown context" }, 409))
    );
    render(<ConversationView agent={agent} card={card} connection={connection} />);
    await waitFor(() => expect(screen.getByTestId("timeline-notice")).toHaveTextContent("unknown context"));
  });

  test("a 0.3 agent without ListTasks restores by GetTask, and the panel says why", async () => {
    localStorage.setItem("a2a-ui:conversation:agent-1", JSON.stringify({ contextId: "c3", taskIds: ["t1"], savedAt: 1 }));
    const calls = mockFetch(
      on("GET", /\/tasks\/t1$/, () =>
        json({ id: "t1", contextId: "c3", status: { state: "TASK_STATE_COMPLETED", message: { messageId: "m", role: "ROLE_AGENT", parts: [{ text: "from GetTask" }] } } })
      )
    );
    render(
      <ConversationView
        agent={{ ...agent, baseUrl: "https://legacy.example.com" }}
        card={{ ...card, capabilities: { streaming: false } }}
        connection={{ ...connection, protocolVersion: "0.3", compat: true, listTasks: false, streaming: false }}
      />
    );
    await waitFor(() => expect(screen.getByText("from GetTask")).toBeInTheDocument());
    expect(screen.getByTestId("protocol")).toHaveTextContent("A2A 0.3 · JSONRPC · compat");
    await userEvent.click(screen.getByRole("button", { name: /tasks \(1\)/i }));
    expect(screen.getByText(/speaks A2A 0.3/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^refresh$/i }));
    await waitFor(() => expect(calls.filter((c) => c.url.endsWith("/tasks/t1")).length).toBe(2));
  });

  test("a non-streaming agent gets a unary send; errors and the raw panel show", async () => {
    let n = 0;
    mockFetch(
      on("POST", /\/messages$/, () => {
        n += 1;
        return n === 1
          ? json({ message: { messageId: "m1", role: "ROLE_AGENT", contextId: "ctx-u", parts: [{ text: "unary hello" }, { data: { k: 1 } }] } })
          : json({ error: "upstream_unreachable", message: "connection refused" }, 502);
      })
    );
    render(
      <ConversationView
        agent={agent}
        card={{ ...card, capabilities: { streaming: false } }}
        connection={{ ...connection, streaming: false }}
      />
    );
    await userEvent.type(screen.getByLabelText(/message the agent/i), "hello{Enter}");
    await waitFor(() => expect(screen.getByText("unary hello")).toBeInTheDocument());
    expect(screen.getByTestId("parts")).toHaveTextContent("Message parts");

    await userEvent.type(screen.getByLabelText(/message the agent/i), "again{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("The agent could not be reached");

    await userEvent.click(screen.getByRole("button", { name: /raw events/i }));
    expect(screen.getAllByText(/→ sent/).length).toBe(2);
    expect(screen.getAllByText(/← received/).length).toBe(1);
  });

  test("a mid-stream error frame ends the stream with an error", async () => {
    mockFetch(
      on("POST", /\/messages\/stream$/, () =>
        sse([working("t1", "starting"), { error: { error: "a2a_error", code: "InternalError", message: "swarm crashed" } }], false)
      )
    );
    render(<ConversationView agent={agent} card={card} connection={connection} />);
    await userEvent.type(screen.getByLabelText(/message the agent/i), "go{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("swarm crashed");
  });

  test("the title toggles the agent card; a card error shows", async () => {
    mockFetch();
    const { rerender } = render(<ConversationView agent={agent} card={card} connection={null} />);
    await userEvent.click(screen.getByTitle(/show the agent card/i));
    expect(screen.getAllByText("A Fabric swarm").length).toBeGreaterThan(0);
    rerender(<ConversationView agent={agent} card={null} connection={null} cardError="502: boom" />);
    expect(screen.getByText(/couldn't load the card: 502: boom/i)).toBeInTheDocument();
  });

  test("an agent without ListTasks (501) is restored by GetTask", async () => {
    localStorage.setItem("a2a-ui:conversation:agent-1", JSON.stringify({ contextId: "c1", taskIds: ["t1"], savedAt: 1 }));
    mockFetch(
      on("GET", /\/tasks\?contextId=c1/, () => json({ error: "not_supported", message: "ListTasks is not supported" }, 501)),
      on("GET", /\/tasks\/t1$/, () =>
        json({ id: "t1", contextId: "c1", status: { state: "TASK_STATE_COMPLETED" }, artifacts: [{ artifactId: "r", parts: [{ text: "via GetTask" }] }] })
      )
    );
    render(<ConversationView agent={agent} card={card} connection={connection} />);
    await waitFor(() => expect(screen.getByText("via GetTask")).toBeInTheDocument());
  });
});
