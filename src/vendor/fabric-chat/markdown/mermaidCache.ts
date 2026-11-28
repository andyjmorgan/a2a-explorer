// Vendored from Fabric src/frontend/src/shared/markdown/mermaidCache.ts at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
export type MermaidResult = { status: 'ready'; svg: string } | { status: 'error'; message: string }

// Diagrams already rendered this session, by source + theme. A block that is unmounted and
// mounted again (the transcript re-keys on some room updates) shows its SVG at once instead of
// the loading placeholder, and nothing is rendered twice.
export const mermaidCache = new Map<string, MermaidResult>()

/** The theme mermaid was last initialised for; null until the first render. */
export const mermaidSetup: { dark: boolean | null } = { dark: null }

/** Test hook: forget rendered diagrams and the initialised theme. */
export function clearMermaidCache() {
  mermaidCache.clear()
  mermaidSetup.dark = null
}
