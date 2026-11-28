import type { AgentCard } from "@/types/a2a";

export interface DetectedAuth {
  kind: "apiKey" | "bearer";
  headerName: string;
  /** e.g. "fab_ access key" (the scheme's bearerFormat). */
  format?: string;
  description?: string;
}

/** The header a card's security schemes ask for: an API-key header, or Authorization: Bearer. */
export function detectAuth(card: AgentCard): DetectedAuth | null {
  if (!card.securitySchemes) return null;
  let bearer: DetectedAuth | null = null;
  for (const value of Object.values(card.securitySchemes)) {
    const scheme = value as {
      apiKeySecurityScheme?: { location?: string; name?: string; description?: string };
      httpAuthSecurityScheme?: { scheme?: string; bearerFormat?: string; description?: string };
      type?: string;
      in?: string;
      name?: string;
      scheme?: string;
      bearerFormat?: string;
      description?: string;
    };
    const apiKey = scheme?.apiKeySecurityScheme ?? (scheme?.type === "apiKey" ? { location: scheme.in, name: scheme.name, description: scheme.description } : undefined);
    if (apiKey?.location === "header" && apiKey.name) {
      return { kind: "apiKey", headerName: apiKey.name, description: apiKey.description };
    }
    const http = scheme?.httpAuthSecurityScheme ?? (scheme?.type === "http" ? scheme : undefined);
    if (!bearer && http?.scheme?.toLowerCase() === "bearer") {
      bearer = { kind: "bearer", headerName: "Authorization", format: http.bearerFormat, description: http.description };
    }
  }
  return bearer;
}

/** A bearer token is stored as the full header value, "Bearer <token>". */
export function withScheme(value: string, detected: DetectedAuth | null, headerName: string): string {
  if (!value) return value;
  const bearer = detected?.kind === "bearer" || headerName.trim().toLowerCase() === "authorization";
  return bearer && !/^bearer\s/i.test(value) ? `Bearer ${value}` : value;
}
