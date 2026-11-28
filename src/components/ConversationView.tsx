import { useMemo, useState } from "react";
import { Bot, Braces, ChevronDown, ChevronUp, ListChecks, MessageSquarePlus, RefreshCw, X } from "lucide-react";
import { AgentChat } from "@/vendor/fabric-chat/agent/AgentChat";
import { TimelineView } from "@/vendor/fabric-chat/agent/TimelineView";
import { CopyButton } from "@/vendor/fabric-chat/agent/CardParts";
import { Button } from "@/vendor/fabric-chat/ui/Button";
import { JsonViewer } from "@/vendor/fabric-chat/ui/JsonViewer";
import { cn } from "@/vendor/fabric-chat/lib";
import { AgentCardPreview } from "./AgentCardPreview";
import { shadeOf } from "./AgentShade";
import { TaskStatePill } from "@/features/conversation/TaskStatePill";
import { isFabricAgent } from "@/features/conversation/fabric";
import { isInterrupted, isTerminal, runningTask, shortId } from "@/features/conversation/model";
import { useConversation } from "@/features/conversation/useConversation";
import type { AgentConnection } from "@/lib/api";
import type { AgentCard } from "@/types/a2a";
import type { AgentSummary } from "@/types/saved-agent";

interface ConversationViewProps {
  agent: AgentSummary;
  card: AgentCard | null;
  connection: AgentConnection | null;
  cardError?: string | null;
}

/** One agent's conversation: the chat, its contextId and its tasks. */
export function ConversationView({ agent, card, connection, cardError }: ConversationViewProps) {
  const chat = useConversation(agent.id, card, connection);
  const { conversation } = chat;
  const [panel, setPanel] = useState<"tasks" | "raw" | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const running = runningTask(conversation);
  const fabric = isFabricAgent(card, agent.baseUrl);
  const shade = shadeOf(agent.iconShade);
  const lastItem = conversation.items[conversation.items.length - 1];
  const followKey = useMemo(
    () => `${conversation.items.length}:${lastItem?.kind === "reply" ? lastItem.text.length : ""}`,
    [conversation.items.length, lastItem]
  );

  const tasks = conversation.taskOrder.map((id) => conversation.tasks[id]).filter(Boolean);

  return (
    <AgentChat
      title={
        <button
          type="button"
          onClick={() => setCardOpen((v) => !v)}
          className="flex cursor-pointer items-center gap-2 text-left"
          title="Show the agent card"
        >
          <span className={`flex size-6 items-center justify-center rounded-md bg-gradient-to-br ${shade.gradient}`}>
            <Bot className="size-3.5 text-white" />
          </span>
          {agent.name}
          {cardOpen ? (
            <ChevronUp className="size-3.5 text-[var(--muted-foreground)]" />
          ) : (
            <ChevronDown className="size-3.5 text-[var(--muted-foreground)]" />
          )}
        </button>
      }
      meta={
        <>
          {connection && (
            <span
              className="rounded-md border border-[var(--border)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]"
              title={`${connection.interfaceUrl}\ncard: ${connection.cardUrl}`}
              data-testid="protocol"
            >
              A2A {connection.protocolVersion} · {connection.protocolBinding}
              {connection.compat ? " · compat" : ""}
            </span>
          )}
          {fabric && (
            <span className="rounded-md bg-accent-subtle px-1.5 py-0.5 text-[11px] font-semibold text-accent-strong dark:text-accent">
              Fabric
            </span>
          )}
          {running && <TaskStatePill state={running.state} />}
        </>
      }
      actions={
        <>
          <ContextChip contextId={conversation.contextId} fabric={fabric} />
          <HeaderButton
            label={`Tasks (${tasks.length})`}
            pressed={panel === "tasks"}
            onClick={() => setPanel(panel === "tasks" ? null : "tasks")}
          >
            <ListChecks className="size-4" />
            <span className="text-xs tabular-nums">{tasks.length}</span>
          </HeaderButton>
          <HeaderButton label="Raw events" pressed={panel === "raw"} onClick={() => setPanel(panel === "raw" ? null : "raw")}>
            <Braces className="size-4" />
          </HeaderButton>
          <Button
            variant="outline"
            className="h-8 rounded-lg px-2.5 text-xs"
            onClick={chat.newConversation}
            title="Start over: the next message carries no contextId"
          >
            <MessageSquarePlus className="size-3.5" /> New conversation
          </Button>
        </>
      }
      banner={
        cardOpen ? (
          <div className="border-b border-[var(--border)] bg-[var(--card)] px-4 pb-4 sm:px-6">
            {card ? (
              <AgentCardPreview card={card} baseUrl={agent.baseUrl} iconShade={agent.iconShade} />
            ) : (
              <p className="pt-3 text-xs text-[var(--muted-foreground)]">
                {cardError ? `Couldn't load the card: ${cardError}` : "Fetching the agent card…"}
              </p>
            )}
          </div>
        ) : cardError ? (
          <p className="border-b border-[var(--border)] bg-danger/5 px-4 py-2 text-xs text-danger sm:px-6">
            Couldn't load the agent card: {cardError}
          </p>
        ) : null
      }
      followKey={followKey}
      onSend={(text) => chat.send(text)}
      onCancel={running ? () => void chat.cancel(running.id) : undefined}
      running={!!running && !isInterrupted(running.state)}
      busy={chat.streaming}
      placeholder={
        running && isInterrupted(running.state)
          ? "The agent is waiting for your answer… (Enter to send)"
          : running
            ? "A task is running. Messages without its task id may be refused (Enter to send)"
            : undefined
      }
      aside={
        panel === "tasks" ? (
          <SidePanel title="Tasks in this conversation" onClose={() => setPanel(null)}>
            <TasksPanel chat={chat} canList={!!connection?.listTasks} />
          </SidePanel>
        ) : panel === "raw" ? (
          <SidePanel title="Raw events" onClose={() => setPanel(null)}>
            {chat.raw.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">Nothing sent or received yet.</p>
            ) : (
              <div className="space-y-2">
                {chat.raw.map((ev, i) => (
                  <div key={i} className="text-xs">
                    <div className="mb-1 font-mono text-[10px] text-[var(--muted-foreground)]">
                      {ev.direction === "sent" ? "→ sent" : "← received"} · {new Date(ev.at).toLocaleTimeString()}
                    </div>
                    <JsonViewer data={ev.body as object} collapsed={1} />
                  </div>
                ))}
              </div>
            )}
          </SidePanel>
        ) : null
      }
    >
      <TimelineView
        items={conversation.items}
        tasks={conversation.tasks}
        onAction={chat.runAction}
        empty={
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center sm:py-24">
            <div className={`mb-5 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br ${shade.gradient}`}>
              <Bot className="size-7 text-white" strokeWidth={1.5} />
            </div>
            <p className="mb-1 text-base font-medium">
              {chat.restoring ? "Loading the conversation…" : `Talk to ${agent.name}`}
            </p>
            <p className="max-w-sm text-sm text-[var(--muted-foreground)]">
              {card?.description ??
                "Replies stream in as the agent works. A new conversation starts without a contextId."}
            </p>
          </div>
        }
      />
    </AgentChat>
  );
}

function HeaderButton({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string;
  pressed: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      variant="ghost"
      className={cn("h-8 gap-1 rounded-lg px-2", pressed && "bg-[var(--elevated)] text-[var(--foreground)]")}
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
    >
      {children}
    </Button>
  );
}

/** The conversation's contextId (for Fabric: the swarm id). */
function ContextChip({ contextId, fabric }: { contextId?: string; fabric: boolean }) {
  return (
    <span
      className="hidden items-center gap-1.5 rounded-md border border-[var(--border)] px-2 py-1 font-mono text-[11px] text-[var(--muted-foreground)] md:inline-flex"
      title={
        contextId
          ? fabric
            ? `contextId (the Fabric swarm id): ${contextId}\nValid until the swarm has been idle for 24 h.`
            : `contextId: ${contextId}`
          : "New conversation: the first message carries no contextId"
      }
      data-testid="context-id"
    >
      ctx {contextId ? shortId(contextId, 12) : "new"}
      {contextId && <CopyButton text={contextId} label="Copy the contextId" />}
    </span>
  );
}

function SidePanel({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <aside className="absolute inset-y-0 right-0 z-10 flex w-full max-w-sm flex-col border-l border-[var(--border)] bg-[var(--card)] shadow-sm lg:static">
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-2.5">
        <h3 className="text-sm font-semibold">{title}</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="cursor-pointer text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
    </aside>
  );
}

function TasksPanel({ chat, canList }: { chat: ReturnType<typeof useConversation>; canList: boolean }) {
  const { conversation } = chat;
  const tasks = conversation.taskOrder.map((id) => conversation.tasks[id]).filter(Boolean).reverse();
  return (
    <div className="space-y-3">
      <div className="space-y-1 text-xs text-[var(--muted-foreground)]">
        <div className="flex items-center gap-1.5">
          <span>contextId</span>
          {conversation.contextId ? (
            <>
              <code className="min-w-0 truncate font-mono text-[var(--foreground)]">{conversation.contextId}</code>
              <CopyButton text={conversation.contextId} label="Copy the contextId" />
            </>
          ) : (
            <span className="italic">none yet (new conversation)</span>
          )}
        </div>
        {canList && conversation.contextId && (
          <Button variant="outline" className="h-7 rounded-lg px-2 text-xs" onClick={() => void chat.reloadTasks()}>
            <RefreshCw className="size-3" /> Reload from the agent (ListTasks)
          </Button>
        )}
        {!canList && <p>This agent speaks A2A 0.3: no ListTasks, so this lists the tasks seen here.</p>}
      </div>
      {tasks.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">No tasks yet.</p>
      ) : (
        <ul className="space-y-2" data-testid="task-list">
          {tasks.map((task) => (
            <li key={task.id} className="space-y-1.5 rounded-xl border border-[var(--border)] p-2.5">
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate font-mono text-xs" title={task.id}>
                  {shortId(task.id, 16)}
                </code>
                <TaskStatePill state={task.state} />
              </div>
              {task.statusText && (
                <p className="line-clamp-2 text-xs text-[var(--muted-foreground)]">{task.statusText}</p>
              )}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-auto text-[10px] text-[var(--faint-foreground)]">
                  {new Date(task.updatedAt).toLocaleTimeString()}
                </span>
                <SmallButton onClick={() => void chat.refresh(task.id)}>Refresh</SmallButton>
                {!isTerminal(task.state) && (
                  <>
                    <SmallButton onClick={() => void chat.reattach(task.id)}>Reattach</SmallButton>
                    <SmallButton onClick={() => void chat.cancel(task.id)} danger>
                      Cancel
                    </SmallButton>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SmallButton({ onClick, danger, children }: { onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "cursor-pointer rounded-md border px-2 py-0.5 text-[11px] font-semibold",
        danger
          ? "border-danger/20 bg-danger/5 text-danger hover:bg-danger/10"
          : "border-[var(--border)] hover:border-accent/40 hover:bg-[var(--elevated)]"
      )}
    >
      {children}
    </button>
  );
}
