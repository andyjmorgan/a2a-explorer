// Vendored from Fabric src/frontend/src/shared/lib/json.ts at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
/** Parse a string that looks like a JSON object/array; undefined otherwise. */
export function looksLikeJson(raw: string): object | undefined {
  const t = raw.trim()
  if (!(t.startsWith('{') || t.startsWith('['))) return undefined
  try {
    const v: unknown = JSON.parse(t)
    return typeof v === 'object' && v !== null ? v : undefined
  } catch {
    return undefined
  }
}
