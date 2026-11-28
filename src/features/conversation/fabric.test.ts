import { describe, expect, test } from "vitest";
import { declaredExtensions, isFabricAgent, readProgress } from "./fabric";
import type { AgentCard } from "@/types/a2a";

const card = (extra: Partial<AgentCard> = {}): AgentCard => ({
  name: "a",
  description: "",
  version: "1",
  defaultInputModes: [],
  defaultOutputModes: [],
  skills: [],
  ...extra,
});

describe("fabric extension", () => {
  test("declaredExtensions reads capabilities.extensions uris", () => {
    expect(declaredExtensions(card({ capabilities: { extensions: [{ uri: "urn:x" }, { uri: "" }] } }))).toEqual(["urn:x"]);
    expect(declaredExtensions(null)).toEqual([]);
  });

  test("isFabricAgent looks at the base URL and the card's interfaces", () => {
    expect(isFabricAgent(null, "https://fabric.andrewmorgan.ai/a2a/demo")).toBe(true);
    expect(
      isFabricAgent(card({ supportedInterfaces: [{ url: "https://fabric.andrewmorgan.ai/a2a/x", protocolBinding: "JSONRPC", protocolVersion: "1.0" }] }))
    ).toBe(true);
    expect(isFabricAgent(card({ url: "not a url" }), "https://example.com")).toBe(false);
  });

  test("readProgress parses known kinds and ignores undeclared URIs", () => {
    const events = readProgress(
      {
        "urn:fabric": {
          events: [
            { kind: "tool_use", toolUseId: "1", tool: "Read", input: { path: "/x" } },
            { kind: "toolComplete", id: "1", output: { ok: true }, is_error: true },
            { type: "thinking", thinking: "hmm", done: true },
            { kind: "agentStatus", member: "m1", text: "busy" },
            { kind: "something", summary: "note" },
            { kind: "toolUse", id: "missing-name" },
            { kind: "toolResult" },
            { kind: "thinking" },
            { kind: "agentSpawn" },
            { kind: "unknown" },
            "not an object",
          ],
        },
        "urn:undeclared": { kind: "thinking", text: "no" },
      },
      ["urn:fabric", "urn:absent"]
    );
    expect(events).toEqual([
      { kind: "toolUse", id: "1", name: "Read", input: { path: "/x" } },
      { kind: "toolResult", id: "1", name: undefined, content: '{\n  "ok": true\n}', isError: true },
      { kind: "thinking", text: "hmm", done: true },
      { kind: "agent", name: "m1", status: undefined, text: "busy" },
      { kind: "note", text: "note" },
    ]);
    expect(readProgress(undefined, ["urn:fabric"])).toEqual([]);
  });
});
