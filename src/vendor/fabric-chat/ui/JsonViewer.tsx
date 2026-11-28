// Vendored from Fabric src/frontend/src/shared/ui/JsonViewer.tsx at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
import ReactJson, { type ThemeObject } from '@microlink/react-json-view'
import { useMemo, type ReactNode } from 'react'
import { cn } from '../lib'
import { useIsDark } from '../lib/theme'

// base16 themes from the app's palette (styles.css tokens), with a transparent
// background so the viewer sits on whatever surface holds it.
const light: ThemeObject = {
  base00: 'transparent',
  base01: '#EEF2EE',
  base02: '#DCE2DD',
  base03: '#7B867F',
  base04: '#56635D',
  base05: '#56635D',
  base06: '#172033',
  base07: '#172033',
  base08: '#A94E52',
  base09: '#39755C',
  base0A: '#9A6B2F',
  base0B: '#9A6B2F',
  base0C: '#4F735D',
  base0D: '#4F735D',
  base0E: '#496F8F',
  base0F: '#9A6B2F',
}
const dark: ThemeObject = {
  base00: 'transparent',
  base01: '#182029',
  base02: '#28322E',
  base03: '#7E8983',
  base04: '#7E8983',
  base05: '#AAB4AE',
  base06: '#F2F5F1',
  base07: '#F2F5F1',
  base08: '#D6787C',
  base09: '#69A487',
  base0A: '#C99A5A',
  base0B: '#C99A5A',
  base0C: '#76947D',
  base0D: '#76947D',
  base0E: '#78A0BE',
  base0F: '#C99A5A',
}

/** Read-only, collapsible JSON tree that follows the light/dark theme. */
export function JsonViewer({
  data,
  collapsed = 1,
  className,
}: {
  data: object
  /** true, or the depth below which nodes start collapsed. */
  collapsed?: boolean | number
  className?: string
}) {
  const isDark = useIsDark()
  return (
    <div className={cn('overflow-auto rounded-lg bg-[var(--elevated)]/60 p-2', className)}>
      <ReactJson
        src={data}
        name={false}
        theme={isDark ? dark : light}
        collapsed={collapsed}
        collapseStringsAfterLength={240}
        displayDataTypes={false}
        displayObjectSize={false}
        enableClipboard
        quotesOnKeys={false}
        indentWidth={2}
        style={{
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          fontSize: 12,
          lineHeight: 1.5,
        }}
      />
    </div>
  )
}

function parseObject(content: string): { value?: object; error?: string } {
  try {
    const value: unknown = JSON.parse(content)
    return typeof value === 'object' && value !== null
      ? { value }
      : { error: 'Not a JSON object or array' }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Invalid JSON' }
  }
}

/**
 * JsonViewer over a raw string: the tree when it parses to an object or array,
 * otherwise the text as-is (or `fallback`, given the parse error).
 */
export function JsonText({
  content,
  collapsed = 2,
  className,
  fallback,
}: {
  content: string
  collapsed?: boolean | number
  className?: string
  fallback?: (error: string) => ReactNode
}) {
  const parsed = useMemo(() => parseObject(content), [content])
  if (parsed.value === undefined) {
    if (fallback) return <>{fallback(parsed.error ?? 'Invalid JSON')}</>
    return (
      <pre className="overflow-auto font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-all">
        {content}
      </pre>
    )
  }
  return <JsonViewer data={parsed.value} collapsed={collapsed} className={className} />
}
