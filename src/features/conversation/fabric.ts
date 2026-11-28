// Rich progress in status updates: Fabric (and any agent that follows the same shape) puts tool
// calls, sub-agents and thinking in `statusUpdate.metadata`, under an extension URI it declares in
// the card's `capabilities.extensions`. Plain clients see only `status.message`; the A2A UI reads
// the payload when the card declares the URI and the payload has a shape it knows.
//
// Accepted payload (one event, or `{ events: [...] }`), field names after Fabric's display events:
//   { kind: "toolUse",    id, name, input? }
//   { kind: "toolResult", id, content | output, isError?, name? }
//   { kind: "thinking",   text, done? }
//   { kind: "agentSpawn" | "agentStatus", name | member, status?, description? | text? }
// Anything else under the URI with a `text` or `summary` becomes a progress note.
import type { AgentCard } from "@/types/a2a";

/** A2A extension URI substrings that mark Fabric's progress extension. Used only for labelling. */
export const FABRIC_HOSTS = ["fabric.andrewmorgan.ai"];

export type ProgressEvent =
  | { kind: "toolUse"; id: string; name: string; input?: Record<string, unknown> }
  | { kind: "toolResult"; id: string; name?: string; content: string; isError: boolean }
  | { kind: "thinking"; text: string; done?: boolean }
  | { kind: "agent"; name: string; status?: string; text?: string }
  | { kind: "note"; text: string };

/** The extension URIs a card declares (they key `statusUpdate.metadata`). */
export function declaredExtensions(card: AgentCard | null | undefined): string[] {
  return (card?.capabilities?.extensions ?? [])
    .map((ext) => (typeof ext === "string" ? ext : ext?.uri))
    .filter((uri): uri is string => typeof uri === "string" && uri.length > 0);
}

/** True when the agent is served by Fabric (its card or URL is on a Fabric host). */
export function isFabricAgent(card: AgentCard | null | undefined, baseUrl?: string): boolean {
  const urls = [baseUrl, card?.url, ...(card?.supportedInterfaces ?? []).map((i) => i.url)];
  return urls.some((u) => !!u && FABRIC_HOSTS.some((host) => hostOf(u) === host));
}

function hostOf(url: string): string | undefined {
  try {
    return new URL(url).host;
  } catch {
    return undefined;
  }
}

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

function stringify(v: unknown): string {
  if (typeof v === "string") return v;
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return String(v);
  }
}

function one(raw: unknown): ProgressEvent | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const p = raw as Record<string, unknown>;
  const kind = str(p.kind) ?? str(p.type);
  switch (kind) {
    case "toolUse":
    case "tool_use": {
      const id = str(p.id) ?? str(p.toolUseId);
      const name = str(p.name) ?? str(p.tool);
      if (!id || !name) return undefined;
      const input = p.input && typeof p.input === "object" ? (p.input as Record<string, unknown>) : undefined;
      return { kind: "toolUse", id, name, input };
    }
    case "toolResult":
    case "toolComplete":
    case "tool_result": {
      const id = str(p.id) ?? str(p.toolUseId);
      if (!id) return undefined;
      return {
        kind: "toolResult",
        id,
        name: str(p.name),
        content: stringify(p.content ?? p.output ?? ""),
        isError: p.isError === true || p.is_error === true,
      };
    }
    case "thinking": {
      const text = str(p.text) ?? str(p.thinking);
      return text ? { kind: "thinking", text, done: p.done === true } : undefined;
    }
    case "agentSpawn":
    case "agentStatus": {
      const name = str(p.name) ?? str(p.member);
      if (!name) return undefined;
      return { kind: "agent", name, status: str(p.status), text: str(p.description) ?? str(p.text) };
    }
    default: {
      const text = str(p.text) ?? str(p.summary);
      return text ? { kind: "note", text } : undefined;
    }
  }
}

/** The progress events in a status update's metadata, under any declared extension URI. */
export function readProgress(
  metadata: Record<string, unknown> | undefined,
  extensions: readonly string[]
): ProgressEvent[] {
  if (!metadata) return [];
  const out: ProgressEvent[] = [];
  for (const uri of extensions) {
    const payload = metadata[uri];
    if (!payload || typeof payload !== "object") continue;
    const events = Array.isArray((payload as { events?: unknown }).events)
      ? ((payload as { events: unknown[] }).events)
      : [payload];
    for (const raw of events) {
      const ev = one(raw);
      if (ev) out.push(ev);
    }
  }
  return out;
}
