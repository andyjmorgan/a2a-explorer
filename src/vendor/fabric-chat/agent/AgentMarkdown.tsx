// Vendored from Fabric src/frontend/src/shared/agent/AgentMarkdown.tsx at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
import { memo } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeSanitize from 'rehype-sanitize'
import { Fences, fenceComponents } from '../markdown/fences'

const remarkPlugins = [remarkGfm]
const rehypePlugins = [rehypeSanitize]
const components = {
  ...fenceComponents,
  a: ({ href, children }: { href?: string; children?: React.ReactNode }) => (
    <a href={href} target="_blank" rel="noreferrer noopener">
      {children}
    </a>
  ),
}

/**
 * Agent prose: GFM markdown, sanitised, links open in a new tab, mermaid fences as diagrams.
 * Memoised on the text: the transcript re-renders at awareness rate, and re-parsing (or worse,
 * remounting a diagram) on every room frame is what made diagrams flicker.
 */
export const AgentMarkdown = memo(function AgentMarkdown({ text }: { text: string }) {
  return (
    <div className="prose prose-sm dark:prose-invert max-w-none min-w-0 prose-pre:rounded-xl prose-pre:bg-[var(--code)] prose-pre:text-[var(--code-foreground)] prose-p:my-2 prose-code:before:content-none prose-code:after:content-none">
      <Fences text={text}>
        <ReactMarkdown
          remarkPlugins={remarkPlugins}
          rehypePlugins={rehypePlugins}
          components={components}
        >
          {text}
        </ReactMarkdown>
      </Fences>
    </div>
  )
})
