import { fetchWithAuth } from "./fetchWithAuth";
import type {
  AgentDetails,
  AgentSummary,
  CreateAgentRequest,
  TestConnectionRequest,
  UpdateAgentRequest,
} from "@/types/saved-agent";
import type { AgentCard, ListTasksResponse, Message, StreamResponse, Task } from "@/types/a2a";
import { readSse } from "./sse";

const AGENTS_BASE = "/api/v1/agents";

async function json<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.text();
    throw new ApiError(response.status, body || response.statusText);
  }
  return (await response.json()) as T;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }

  /** The backend's JSON error body (`{error, code, message, …}`), when it sent one. */
  get body(): ApiErrorBody | undefined {
    try {
      const parsed = JSON.parse(this.message) as unknown;
      return parsed && typeof parsed === "object" ? (parsed as ApiErrorBody) : undefined;
    } catch {
      return undefined;
    }
  }
}

/** The backend's error body: `error` is our code; A2A errors add the upstream `code` and `message`. */
export interface ApiErrorBody {
  error?: string;
  code?: string;
  codeValue?: number;
  message?: string;
  reason?: string;
  innerMessage?: string;
}

/** An `event: error` frame in the middle of a stream. */
export class StreamError extends Error {
  readonly body: ApiErrorBody;

  constructor(body: ApiErrorBody) {
    super(body.message ?? body.error ?? "Stream failed");
    this.name = "StreamError";
    this.body = body;
  }
}

/** How the backend talks to a saved agent, from its card. */
export interface AgentConnection {
  cardUrl: string;
  interfaceUrl: string;
  protocolBinding: string;
  protocolVersion: string;
  /** A 0.3 agent, reached through the SDK's v0.3 compat client. */
  compat: boolean;
  streaming: boolean;
  /** ListTasks is available (A2A 1.0 only). */
  listTasks: boolean;
}

async function* streamEvents(response: Response): AsyncGenerator<StreamResponse> {
  if (!response.ok || !response.body) {
    const body = await response.text();
    throw new ApiError(response.status, body || response.statusText);
  }
  for await (const frame of readSse(response.body)) {
    if (frame.event === "done") return;
    if (frame.event === "error") throw new StreamError(safeJson(frame.data) ?? { message: frame.data });
    if (frame.event === "message") {
      const parsed = safeJson(frame.data);
      if (parsed) yield parsed as StreamResponse;
    }
  }
}

function safeJson(text: string): ApiErrorBody | undefined {
  try {
    return JSON.parse(text) as ApiErrorBody;
  } catch {
    return undefined;
  }
}

/** Saved-agent CRUD. */
export const agentsApi = {
  list: async (): Promise<AgentSummary[]> =>
    json(await fetchWithAuth(AGENTS_BASE)),

  get: async (id: string): Promise<AgentDetails> =>
    json(await fetchWithAuth(`${AGENTS_BASE}/${id}`)),

  create: async (body: CreateAgentRequest): Promise<AgentDetails> =>
    json(
      await fetchWithAuth(AGENTS_BASE, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
    ),

  update: async (id: string, body: UpdateAgentRequest): Promise<AgentDetails> =>
    json(
      await fetchWithAuth(`${AGENTS_BASE}/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
    ),

  delete: async (id: string): Promise<void> => {
    const response = await fetchWithAuth(`${AGENTS_BASE}/${id}`, { method: "DELETE" });
    if (!response.ok && response.status !== 204) {
      throw new ApiError(response.status, response.statusText);
    }
  },
};

/** Wire shape of the backend's SendMessageRequest (A2A SDK type) — the SPA only sends a message. */
export interface SendMessageRequestBody {
  message: Message;
  configuration?: {
    acceptedOutputModes?: string[];
    historyLength?: number;
    // A2A v1.0 field name and inverted semantics from v0.3's `blocking`.
    returnImmediately?: boolean;
  };
  metadata?: Record<string, unknown>;
}

/** The backend mirrors the A2A SDK's discriminated envelope: exactly one of task | message is set. */
export interface SendMessageResponseBody {
  task?: import("@/types/a2a").Task;
  message?: Message;
}

/** First-party A2A protocol surface. The browser only talks to our backend. */
export const a2aApi = {
  testConnection: async (body: TestConnectionRequest): Promise<AgentCard> =>
    json(
      await fetchWithAuth(`${AGENTS_BASE}/test-connection`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
    ),

  getCard: async (id: string): Promise<AgentCard> =>
    json(await fetchWithAuth(`${AGENTS_BASE}/${id}/card`)),

  sendMessage: async (id: string, body: SendMessageRequestBody): Promise<SendMessageResponseBody> =>
    json(
      await fetchWithAuth(`${AGENTS_BASE}/${id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
    ),

  getTask: async (id: string, taskId: string): Promise<Task> =>
    json(
      await fetchWithAuth(`${AGENTS_BASE}/${id}/tasks/${encodeURIComponent(taskId)}`)
    ),

  connection: async (id: string): Promise<AgentConnection> =>
    json(await fetchWithAuth(`${AGENTS_BASE}/${id}/connection`)),

  /** SendStreamingMessage: the agent's events as they arrive (SSE through the backend). */
  streamMessage: async function* (
    id: string,
    body: SendMessageRequestBody,
    signal?: AbortSignal
  ): AsyncGenerator<StreamResponse> {
    const response = await fetchWithAuth(`${AGENTS_BASE}/${id}/messages/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(body),
      signal,
    });
    yield* streamEvents(response);
  },

  /** SubscribeToTask: reattach to a running task (e.g. after the tab was closed). */
  subscribe: async function* (id: string, taskId: string, signal?: AbortSignal): AsyncGenerator<StreamResponse> {
    const response = await fetchWithAuth(
      `${AGENTS_BASE}/${id}/tasks/${encodeURIComponent(taskId)}/subscribe`,
      { headers: { Accept: "text/event-stream" }, signal }
    );
    yield* streamEvents(response);
  },

  /** ListTasks for one conversation (A2A 1.0; 501 for 0.3 agents). */
  listTasks: async (id: string, contextId: string, pageToken?: string): Promise<ListTasksResponse> => {
    const query = new URLSearchParams({ contextId, pageSize: "50" });
    if (pageToken) query.set("pageToken", pageToken);
    return json(await fetchWithAuth(`${AGENTS_BASE}/${id}/tasks?${query}`));
  },

  cancelTask: async (id: string, taskId: string): Promise<Task> =>
    json(
      await fetchWithAuth(`${AGENTS_BASE}/${id}/tasks/${encodeURIComponent(taskId)}/cancel`, {
        method: "POST",
      })
    ),
};
