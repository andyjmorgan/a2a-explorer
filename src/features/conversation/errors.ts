import { ApiError, StreamError, type ApiErrorBody } from "@/lib/api";

export interface FriendlyError {
  title: string;
  detail?: string;
  /** The backend's or the agent's error code (`a2a_error` → the A2A code). */
  code?: string;
  status?: number;
}

const TITLES: Record<string, string> = {
  ssrf_rejected: "That address is not allowed",
  upstream_unreachable: "The agent could not be reached",
  upstream_timeout: "The agent did not answer in time",
  streaming_unsupported: "This agent does not stream",
  not_supported: "The agent does not support this",
  internal_error: "Something went wrong in A2A UI",
  card_not_found: "No agent card was found",
  no_supported_interface: "The agent offers no interface A2A UI can use",
};

/** A readable title + detail for anything the API or a stream throws. */
export function describeError(err: unknown): FriendlyError {
  if (err instanceof StreamError) return fromBody(err.body);
  if (err instanceof ApiError) {
    const body = err.body;
    if (body) return { ...fromBody(body), status: err.status };
    return { title: `Request failed (${err.status})`, detail: err.message || undefined, status: err.status };
  }
  if (err instanceof Error) return { title: err.message };
  return { title: String(err) };
}

function fromBody(body: ApiErrorBody): FriendlyError {
  if (body.error === "a2a_error") {
    return {
      title: "The agent returned an error",
      detail: body.message,
      code: body.code ?? (body.codeValue !== undefined ? String(body.codeValue) : undefined),
    };
  }
  const code = body.error;
  return {
    title: (code && TITLES[code]) || body.message || code || "Request failed",
    detail: body.message && code && TITLES[code] ? body.message : body.innerMessage ?? body.reason,
    code,
  };
}

/**
 * The agent refused a message because a task is already running in the conversation. Fabric
 * allows one running task (orchestrator turn) per context and rejects a second message unless it
 * names that task; other agents may do the same. The A2A error code for it is not fixed, so this
 * looks at the conflict status plus the wording.
 */
export function isBusyRejection(err: FriendlyError): boolean {
  if (err.status !== undefined && err.status !== 409) return false;
  const text = `${err.code ?? ""} ${err.detail ?? ""}`.toLowerCase();
  return /busy|already running|in progress|running (task|turn)|turn is running|not terminal|active task/.test(text);
}
