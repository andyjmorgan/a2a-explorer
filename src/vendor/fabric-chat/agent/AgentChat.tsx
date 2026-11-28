// Adapted from Fabric src/frontend/src/shared/agent/AgentChat.tsx at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Not overwritten by scripts/sync-fabric-chat.sh: it prints Fabric's upstream diff instead.
//
// Trimmed for A2A: no rooms (presence, drafts, pointers, awareness), comments and highlights,
// sharing, approvals, terminals, files/changes/agents side panels, image attachments or slash
// commands. What is left is Fabric's chat frame: the header row, the transcript that stays
// pinned to the bottom while new output arrives, and the composer (Enter sends, Shift+Enter
// breaks the line, the box grows upwards).
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { CircleStop, Loader2, Send } from 'lucide-react'
import { cn } from '../lib'
import { Button } from '../ui/Button'

export interface AgentChatProps {
  title: ReactNode
  /** Beside the title: status pills, ids. */
  meta?: ReactNode
  /** Header buttons on the right. */
  actions?: ReactNode
  /** Under the header, above the transcript (e.g. the agent card). */
  banner?: ReactNode
  /** The transcript. */
  children: ReactNode
  /** Changes whenever the transcript grows, so the view can follow it. */
  followKey?: unknown
  /** Send a message. Resolve `false` to keep the draft. */
  onSend?: (text: string) => Promise<boolean | void> | boolean | void
  /** Shown while a task runs: cancels it. */
  onCancel?: () => void
  /** A task is running in this conversation. */
  running?: boolean
  /** A send is in flight. */
  busy?: boolean
  placeholder?: string
  /** A side panel beside the transcript (the task list). */
  aside?: ReactNode
  className?: string
}

const sendsOnKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) =>
  e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing

export function AgentChat({
  title,
  meta,
  actions,
  banner,
  children,
  followKey,
  onSend,
  onCancel,
  running,
  busy,
  placeholder,
  aside,
  className,
}: AgentChatProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const composer = useRef<HTMLTextAreaElement>(null)
  const [draft, setDraft] = useState('')
  
  // Follow new output while the reader is at the bottom; leave them be once they scroll up.
  useLayoutEffect(() => {
    const el = scroller.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [followKey])

  // Grow the composer upwards with the draft, up to 40% of the viewport.
  useEffect(() => {
    const el = composer.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [draft])

  // The composer never waits for the reply: a follow-up can go to a running task.
  const send = () => {
    const text = draft.trim()
    if (!text || !onSend) return
    stick.current = true
    setDraft('')
    void Promise.resolve(onSend(text)).then((kept) => {
      if (kept === false) setDraft(text)
    })
    composer.current?.focus()
  }

  return (
    <div className={cn('relative flex h-full min-h-0 min-w-0', className)}>
      <div className="flex h-full min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--border)] bg-[var(--card)] px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 flex-wrap items-center gap-2" data-testid="header-left">
            <h2 className="min-w-0 truncate text-base font-semibold">{title}</h2>
            {meta}
            {onCancel && running && (
              <Button
                variant="outline"
                className="h-7 rounded-lg px-2.5 text-xs"
                onClick={onCancel}
                title="Cancel the running task; the conversation stays"
              >
                <CircleStop className="size-3.5" /> Cancel
              </Button>
            )}
          </div>
          <div className="ml-auto flex items-center gap-1.5" data-testid="header-right">
            {actions}
          </div>
        </header>
        {banner}

        <div
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
          }}
          className="relative min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6"
          data-testid="transcript"
        >
          <div className="mx-auto max-w-3xl">{children}</div>
        </div>

        {onSend && (
          <div className="border-t border-[var(--border)] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
            <div className="relative mx-auto max-w-3xl">
              <textarea
                ref={composer}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (sendsOnKey(e)) {
                    e.preventDefault()
                    send()
                  }
                }}
                aria-label="Message the agent"
                placeholder={placeholder ?? 'Send a message… (Enter to send, Shift+Enter for a new line)'}
                rows={2}
                className="block max-h-[40vh] min-h-11 w-full resize-none overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--elevated)] py-2 pr-11 pl-3 text-sm text-[var(--foreground)] outline-none placeholder:text-[var(--muted-foreground)] focus:border-accent/65 focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_15%,transparent)]"
              />
              <button
                type="button"
                aria-label="Send"
                title="Send"
                onClick={() => send()}
                disabled={!draft.trim()}
                className="absolute right-2 bottom-2 grid size-7 cursor-pointer place-items-center rounded-lg bg-accent text-[var(--on-accent)] transition hover:bg-accent-strong disabled:pointer-events-none disabled:opacity-40"
              >
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
              </button>
            </div>
          </div>
        )}
      </div>
      {aside}
    </div>
  )
}
