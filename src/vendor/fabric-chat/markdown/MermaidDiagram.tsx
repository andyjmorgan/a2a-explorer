// Vendored from Fabric src/frontend/src/shared/markdown/MermaidDiagram.tsx at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
import { memo, useEffect, useState } from 'react'
import DOMPurify from 'dompurify'
import { useIsDark } from '../lib/theme'

import { mermaidCache as cache, mermaidSetup, type MermaidResult as Result } from './mermaidCache'

/** A rendered result is only valid for the source and theme it was produced from. */
type Rendered = { key: string; result: Result }

/**
 * Renders one `mermaid` fence to inline SVG. The library is loaded on first use only, the
 * output goes through DOMPurify before it touches the DOM, and the fence's source stays in the
 * page (hidden, or shown by the toggle) so raw-text comment anchors keep resolving.
 *
 * Rendering happens only when the source or the theme changes; while a new render is pending
 * the previous SVG stays in place, so a changed diagram never blanks between versions.
 */
export const MermaidDiagram = memo(function MermaidDiagram({ source }: { source: string }) {
  const isDark = useIsDark()
  const key = `${isDark ? 'dark' : 'light'}\n${source}`
  const [rendered, setRendered] = useState<Rendered | null>(null)
  const [showSource, setShowSource] = useState(false)
  // The cache answers synchronously; otherwise whatever was rendered last (this key or the
  // previous one) stays visible, and only a block that has never rendered shows the placeholder.
  const cached = cache.get(key)
  const state: Result | { status: 'loading' } =
    rendered?.key === key ? rendered.result : (cached ?? rendered?.result ?? { status: 'loading' })
  const pending = !cached && rendered?.key !== key

  useEffect(() => {
    if (!pending) return
    let cancelled = false
    renderMermaid(source, isDark, `mermaid-${hash(key)}`).then(
      (svg) => {
        const result: Result = { status: 'ready', svg }
        cache.set(key, result)
        if (!cancelled) setRendered({ key, result })
      },
      (error: unknown) => {
        const result: Result = { status: 'error', message: describe(error) }
        cache.set(key, result)
        if (!cancelled) setRendered({ key, result })
      },
    )
    return () => {
      cancelled = true
    }
  }, [key, source, isDark, pending])

  const sourceBlock = (
    <pre className={showSource || state.status === 'error' ? undefined : 'sr-only'}>
      <code className="language-mermaid">{source}</code>
    </pre>
  )

  return (
    <div className="not-prose my-2" data-mermaid>
      {state.status === 'ready' && (
        <div
          className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--elevated)] p-3 [&_svg]:mx-auto [&_svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: state.svg }}
        />
      )}
      {state.status === 'loading' && (
        <div className="rounded-xl border border-dashed border-[var(--border)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
          Rendering diagram…
        </div>
      )}
      {sourceBlock}
      {state.status === 'error' && (
        <p className="mt-1 text-xs text-danger" role="alert">
          Diagram did not render: {state.message}
        </p>
      )}
      {state.status === 'ready' && (
        <button
          type="button"
          className="mt-1 text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          aria-pressed={showSource}
          onClick={() => setShowSource((v) => !v)}
        >
          {showSource ? 'Hide source' : 'Source'}
        </button>
      )}
    </div>
  )
})

/** Stable, CSS-id-safe digest of the source + theme (FNV-1a), used as mermaid's element id. */
function hash(text: string) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(36)
}

async function renderMermaid(source: string, dark: boolean, id: string) {
  const { default: mermaid } = await import('mermaid')
  if (mermaidSetup.dark !== dark) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: dark ? 'dark' : 'default',
      fontFamily: 'inherit',
      // Both switches: mermaid 12's unified renderer reads the top-level one, the old flowchart
      // renderer its own. With HTML labels on, node labels come out as <foreignObject>, which
      // the sanitiser drops (edge labels are plain <text>, so only node text vanished).
      htmlLabels: false,
      flowchart: { htmlLabels: false },
    })
    mermaidSetup.dark = dark
  }
  const { svg } = await mermaid.render(id, source)
  return DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true, html: true },
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed'],
  })
}

function describe(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  // Mermaid's parse errors start with the useful line and go on with the full token dump.
  return message.split('\n').slice(0, 2).join(' ').trim() || 'unknown error'
}
