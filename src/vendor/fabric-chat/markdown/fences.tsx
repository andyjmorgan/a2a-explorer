// Vendored from Fabric src/frontend/src/shared/markdown/fences.tsx at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
import { createContext, useContext, type ComponentProps, type ReactNode } from 'react'
import type { Element, Text } from 'hast'
import { MermaidDiagram } from './MermaidDiagram'
import { openFenceTail } from './openFence'

// eslint-disable-next-line react-refresh/only-export-components
export { openFenceTail }

function fenceSource(node: Element | undefined): { language: string | null; code: string } | null {
  const code = node?.children.find(
    (c): c is Element => c.type === 'element' && c.tagName === 'code',
  )
  if (!code) return null
  const classes = code.properties?.className
  const list = Array.isArray(classes)
    ? classes.map(String)
    : typeof classes === 'string'
      ? [classes]
      : []
  const language = list.find((c) => c.startsWith('language-'))?.slice('language-'.length) ?? null
  const text = code.children
    .filter((c): c is Text => c.type === 'text')
    .map((c) => c.value)
    .join('')
  return { language, code: text }
}

// The open-fence tail travels by context so `Pre` can be one module-level component. A `pre`
// component created per render has a new identity each time, and React remounts its subtree on
// every parent render: that is what made diagrams re-render and flash.
const OpenFence = createContext<string | null>(null)

/** Wrap a markdown renderer in this so `fenceComponents` knows whether a fence is still open. */
export function Fences({ text, children }: { text: string; children: ReactNode }) {
  return <OpenFence.Provider value={openFenceTail(text)}>{children}</OpenFence.Provider>
}

type PreProps = ComponentProps<'pre'> & { node?: Element }

function Pre({ node, children, ...rest }: PreProps) {
  const tail = useContext(OpenFence)
  const fence = fenceSource(node)
  if (fence?.language === 'mermaid') {
    const source = fence.code.replace(/\n$/, '')
    const stillOpen = tail !== null && source === tail.replace(/\n$/, '')
    if (!stillOpen) return <MermaidDiagram source={source} />
  }
  return <pre {...rest}>{children}</pre>
}

/**
 * react-markdown `components` that turn a closed ```mermaid fence into a diagram. Everything else
 * renders as the usual `<pre>`. One constant: a stable component identity is what keeps a
 * diagram mounted across the parent's renders.
 */
// eslint-disable-next-line react-refresh/only-export-components
export const fenceComponents = { pre: Pre }
