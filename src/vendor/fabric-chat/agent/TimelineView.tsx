// Adapted from Fabric src/frontend/src/shared/agent/TimelineView.tsx at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Not overwritten by scripts/sync-fabric-chat.sh: it prints Fabric's upstream diff instead.
//
// Trimmed for A2A: no rooms (principals, avatars, activity), comments (anchors, commented
// blocks), approvals, terminals (ShellCommandCard), web-search, git/PR/file chips, sub-agent
// threads, windowing, earlier-history dividers or runtime/session/MCP lines. The items are the
// A2A conversation's (src/features/conversation/model.ts); the prompt bubble, block rendering
// (AgentMarkdown, ToolCard, ThinkingCard), state/notice dividers and the error box keep Fabric's
// markup and tones.
import { Bot, CircleAlert, ListChecks } from 'lucide-react'
import type { Part } from '@/types/a2a'
import { shortId, type ErrorAction, type Item, type TaskInfo } from '@/features/conversation/model'
import { TaskStatePill } from '@/features/conversation/TaskStatePill'
import { cn } from '../lib'
import { JsonViewer } from '../ui/JsonViewer'
import { PulseDots } from '../ui/PulseDots'
import { AgentMarkdown } from './AgentMarkdown'
import { CopyButton } from './CardParts'
import { ThinkingCard } from './ThinkingCard'
import { ToolCard } from './ToolCard'
import { TONES } from './tones'

export interface TimelineViewProps {
  items: Item[]
  tasks: Record<string, TaskInfo>
  onAction?: (action: ErrorAction) => void
  /** Shown when there are no items. */
  empty?: React.ReactNode
}

/** The conversation, in order; live replies and thinking stream in place. */
export function TimelineView({ items, tasks, onAction, empty }: TimelineViewProps) {
  if (items.length === 0) return <>{empty}</>
  // The newest progress line of a running task gets the working dots.
  const lastProgress = new Map<string, string>()
  for (const item of items) if (item.kind === 'progress') lastProgress.set(item.taskId, item.key)
  return (
    <div className="space-y-3" data-testid="timeline">
      {items.map((item) => (
        <div key={item.key} className="space-y-2">
          <ItemView
            item={item}
            tasks={tasks}
            onAction={onAction}
            latest={item.kind === 'progress' && lastProgress.get(item.taskId) === item.key}
          />
        </div>
      ))}
    </div>
  )
}

function ItemView({
  item,
  tasks,
  onAction,
  latest,
}: {
  item: Item
  tasks: Record<string, TaskInfo>
  onAction?: (action: ErrorAction) => void
  latest: boolean
}) {
  switch (item.kind) {
    case 'prompt':
      return (
        <div className="block-in flex items-end justify-end gap-2" data-testid="prompt">
          <div className="max-w-[85%] space-y-1">
            <div className="rounded-2xl rounded-br-md border border-accent/20 bg-accent/10 px-4 py-2 text-sm whitespace-pre-wrap">
              {item.text}
            </div>
          </div>
        </div>
      )
    case 'reply':
      return (
        <div className="group/reply block-in relative min-w-0" data-testid="reply" data-live={item.live || undefined}>
          <AgentMarkdown text={item.text} />
          {item.live ? (
            <PulseDots />
          ) : (
            <div className="absolute top-1 -right-6 opacity-0 transition-opacity group-hover/reply:opacity-100 focus-within:opacity-100">
              <CopyButton text={item.text} label="Copy the reply" />
            </div>
          )}
        </div>
      )
    case 'progress': {
      const running = latest && !isDone(tasks[item.taskId])
      return (
        <div
          className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]"
          data-testid="progress"
        >
          {running ? <PulseDots /> : <span className="size-1 shrink-0 rounded-full bg-[var(--border-strong)]" />}
          <span className="min-w-0 whitespace-pre-wrap">{item.text}</span>
        </div>
      )
    }
    case 'tool':
      return (
        <ToolCard
          name={item.name}
          input={item.input}
          result={item.result}
          durationMs={item.endedAt !== undefined ? item.endedAt - item.at : undefined}
        />
      )
    case 'thinking':
      return <ThinkingCard text={item.text} live={item.live} />
    case 'agent': {
      const tone = TONES.running
      return (
        <div
          className={cn(
            'block-in my-1 inline-flex max-w-full items-center gap-2 rounded-full border border-dashed px-3 py-1 text-xs text-[var(--muted-foreground)]',
            tone.border,
            tone.bg,
          )}
          data-testid="subagent"
        >
          <Bot className={cn('size-3.5 shrink-0', tone.text)} />
          <span className="shrink-0 font-medium text-[var(--foreground)]">{item.name}</span>
          {item.status && <span className="shrink-0">· {item.status}</span>}
          {item.text && <span className="min-w-0 truncate">· {item.text}</span>}
        </div>
      )
    }
    case 'parts':
      return <PartsCard label={item.label} parts={item.parts} />
    case 'task': {
      const task = tasks[item.taskId]
      return (
        <div
          className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]"
          data-testid="task-divider"
        >
          <div className="h-px flex-1 bg-[var(--border)]" />
          <ListChecks className="size-3.5" aria-hidden />
          <span className="font-mono" title={item.taskId}>
            task {shortId(item.taskId)}
          </span>
          {task && <TaskStatePill state={task.state} />}
          <div className="h-px flex-1 bg-[var(--border)]" />
        </div>
      )
    }
    case 'notice':
      return (
        <div
          className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]"
          data-testid="timeline-notice"
        >
          <div className="h-px flex-1 bg-[var(--border)]" />
          <span>{item.text}</span>
          <div className="h-px flex-1 bg-[var(--border)]" />
        </div>
      )
    case 'error':
      return (
        <div
          role="alert"
          className={cn(
            'flex items-start gap-2 rounded-xl border p-3 text-sm',
            TONES.danger.border,
            TONES.danger.bg,
          )}
          data-testid="timeline-error"
        >
          <CircleAlert className={cn('mt-0.5 size-4 shrink-0', TONES.danger.text)} />
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className={cn('font-semibold', TONES.danger.text)}>{item.title}</p>
            {item.detail && (
              <p className="text-xs whitespace-pre-wrap text-[var(--muted-foreground)]">{item.detail}</p>
            )}
            {item.actions && onAction && (
              <div className="flex flex-wrap gap-2 pt-1">
                {item.actions.map((action) => (
                  <button
                    key={action.kind}
                    type="button"
                    onClick={() => onAction(action)}
                    className="cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-xs font-semibold text-[var(--foreground)] hover:border-accent/40 hover:bg-[var(--elevated)]"
                  >
                    {ACTION_LABEL[action.kind]}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )
  }
}

const ACTION_LABEL: Record<ErrorAction['kind'], string> = {
  sendToTask: 'Send to the running task',
  cancelTask: 'Cancel the running task',
  newConversation: 'New conversation',
}

const isDone = (task: TaskInfo | undefined) =>
  !!task &&
  ['TASK_STATE_COMPLETED', 'TASK_STATE_FAILED', 'TASK_STATE_CANCELED', 'TASK_STATE_REJECTED'].includes(
    task.state,
  )

/** File and data parts have no chat rendering of their own: the JSON viewer shows them. */
function PartsCard({ label, parts }: { label: string; parts: Part[] }) {
  // Parts arrive with every field present (null when unused); show only what is set.
  const shown = parts.map(
    (part) => Object.fromEntries(Object.entries(part).filter(([, v]) => v !== null && v !== undefined)) as Part,
  )
  return (
    <div
      className="block-in overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] text-xs"
      data-testid="parts"
    >
      <div className="flex items-center justify-between px-3 py-2">
        <span className="text-[10px] font-semibold tracking-wider text-[var(--muted-foreground)] uppercase">
          {label}
        </span>
        <CopyButton text={JSON.stringify(shown, null, 2)} label="Copy the parts as JSON" />
      </div>
      <JsonViewer data={shown.length === 1 ? shown[0] : shown} collapsed={2} className="m-2 mt-0 max-h-72" />
    </div>
  )
}
