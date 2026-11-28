import { describe, expect, test } from "vitest";
import { detectAuth, withScheme } from "./agentAuth";
import type { AgentCard } from "@/types/a2a";

const card = (securitySchemes: Record<string, unknown> | undefined) =>
  ({ name: "a", description: "", version: "1", defaultInputModes: [], defaultOutputModes: [], skills: [], securitySchemes }) as AgentCard;

describe("agent auth", () => {
  test("API-key headers win over bearer; legacy 0.3 shapes are read too", () => {
    expect(detectAuth(card({ b: { httpAuthSecurityScheme: { scheme: "bearer" } }, k: { apiKeySecurityScheme: { location: "header", name: "X-Key" } } }))).toMatchObject({ kind: "apiKey", headerName: "X-Key" });
    expect(detectAuth(card({ k: { type: "apiKey", in: "header", name: "X-Legacy" } }))).toMatchObject({ kind: "apiKey", headerName: "X-Legacy" });
    expect(detectAuth(card({ h: { type: "http", scheme: "Bearer", bearerFormat: "JWT" } }))).toEqual({ kind: "bearer", headerName: "Authorization", format: "JWT", description: undefined });
    expect(detectAuth(card({ o: { openIdConnectSecurityScheme: { openIdConnectUrl: "x" } } }))).toBeNull();
    expect(detectAuth(card(undefined))).toBeNull();
  });

  test("bearer values get their scheme once", () => {
    const bearer = { kind: "bearer" as const, headerName: "Authorization" };
    expect(withScheme("fab_x", bearer, "Authorization")).toBe("Bearer fab_x");
    expect(withScheme("Bearer fab_x", bearer, "Authorization")).toBe("Bearer fab_x");
    expect(withScheme("tok", null, "authorization")).toBe("Bearer tok");
    expect(withScheme("k", null, "X-API-Key")).toBe("k");
    expect(withScheme("", bearer, "Authorization")).toBe("");
  });
});
