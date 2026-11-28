// Vendored from Fabric src/frontend/src/shared/markdown/openFence.ts at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
/**
 * The text after the last fence opener when the markdown ends inside an open fence, else null.
 * While a block streams, an unclosed ```mermaid fence must stay a code block: remark closes it at
 * the end of the document, so the parser alone cannot tell "closed" from "still arriving".
 */
export function openFenceTail(text: string): string | null {
  const lines = text.split('\n')
  let open: string | null = null
  let start = 0
  for (let i = 0; i < lines.length; i++) {
    const match = /^ {0,3}(`{3,}|~{3,})/.exec(lines[i])
    if (!match) continue
    const marker = match[1]
    if (open === null) {
      open = marker
      start = i + 1
    } else if (marker[0] === open[0] && marker.length >= open.length) {
      open = null
    }
  }
  return open === null ? null : lines.slice(start).join('\n')
}
