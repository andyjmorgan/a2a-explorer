// Vendored from Fabric src/frontend/src/shared/agent/format.ts at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
/** 840 -> "840ms", 12854 -> "12.9s". */
export function formatDuration(ms: number): string {
  return ms < 1000 ? `${Math.max(0, Math.round(ms))}ms` : `${(ms / 1000).toFixed(1)}s`
}

/** 43_690 -> "43.7k" — compact counts for tight rows. */
export function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}m`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(Math.round(n))
}

/** "agent/qwen3.6:35b-a3b" -> "qwen3.6:35b-a3b" (the gateway prefix is noise in the UI). */
export function shortModel(model: string | undefined): string | undefined {
  return model?.replace(/^agent\//, '')
}

/** `mcp__server__tool` -> { server, tool }; undefined for built-in tools. */
export function splitMcpTool(name: string): { server: string; tool: string } | undefined {
  if (!name.startsWith('mcp__')) return undefined
  const [, server, ...rest] = name.split('__')
  return rest.length ? { server, tool: rest.join('__') } : { server, tool: '' }
}
