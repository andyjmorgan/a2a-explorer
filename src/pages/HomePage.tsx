import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { AgentCardsGrid } from "@/components/AgentCardsGrid";
import { AgentsSidebar } from "@/components/AgentsSidebar";
import { AgentWizard } from "@/components/AgentWizard";
import { AppHeader } from "@/components/AppHeader";
import { ConversationView } from "@/components/ConversationView";
import { agentsApi, a2aApi, ApiError, type AgentConnection } from "@/lib/api";
import type { AgentCard } from "@/types/a2a";
import type { AgentDetails, AgentSummary } from "@/types/saved-agent";

type WizardState =
  | { mode: "hidden" }
  | { mode: "new" }
  | { mode: "edit"; editing: AgentDetails };

export function HomePage() {
  const [agents, setAgents] = useState<AgentSummary[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [wizard, setWizard] = useState<WizardState>({ mode: "hidden" });
  const [error, setError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const closeSidebar = () => setSidebarOpen(false);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const list = await agentsApi.list();
      setAgents(list);
      if (list.length === 0) {
        setWizard({ mode: "new" });
      } else {
        // The conversation comes first: open the agent used last (the grid stays one click away).
        setSelectedId((current) => current ?? mostRecent(list)?.id ?? null);
      }
    } catch (err) {
      setError(messageFromError(err));
      setAgents([]);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleEdit = useCallback(async (id: string) => {
    try {
      const details = await agentsApi.get(id);
      setWizard({ mode: "edit", editing: details });
    } catch (err) {
      setError(messageFromError(err));
    }
  }, []);

  const handleDelete = useCallback(
    async (id: string) => {
      try {
        await agentsApi.delete(id);
        if (selectedId === id) setSelectedId(null);
        await refresh();
      } catch (err) {
        setError(messageFromError(err));
      }
    },
    [refresh, selectedId]
  );

  const handleSaved = useCallback(
    async (details: AgentDetails) => {
      setWizard({ mode: "hidden" });
      await refresh();
      setSelectedId(details.id);
    },
    [refresh]
  );

  if (agents === null) {
    return (
      <div className="h-screen flex flex-col">
        <AppHeader />
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin" />
          <span className="text-sm">Loading your agents…</span>
        </div>
      </div>
    );
  }

  const selected = selectedId ? agents.find((a) => a.id === selectedId) : null;

  const handleSelectFromSidebar = (id: string) => {
    setSelectedId(id);
    closeSidebar();
  };
  const handleEditFromSidebar = (id: string) => {
    closeSidebar();
    handleEdit(id);
  };
  const handleDeleteFromSidebar = (id: string) => {
    closeSidebar();
    handleDelete(id);
  };
  const handleNewAgentFromSidebar = () => {
    closeSidebar();
    setWizard({ mode: "new" });
  };

  return (
    <div className="h-screen flex flex-col">
      <AppHeader onMenuClick={() => setSidebarOpen(true)} />
      <div className="flex-1 min-h-0 flex">
        <AgentsSidebar
          agents={agents}
          selectedId={selectedId}
          onSelect={handleSelectFromSidebar}
          onNewAgent={handleNewAgentFromSidebar}
          onEdit={handleEditFromSidebar}
          onDelete={handleDeleteFromSidebar}
          open={sidebarOpen}
          onClose={closeSidebar}
          onShowAll={() => {
            setSelectedId(null);
            setWizard({ mode: "hidden" });
            closeSidebar();
          }}
        />

        <main className="flex-1 min-w-0 min-h-0 overflow-hidden">
          {error && (
            <div className="m-4 p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>{error}</div>
            </div>
          )}

          {wizard.mode !== "hidden" ? (
            <AgentWizard
              editing={wizard.mode === "edit" ? wizard.editing : null}
              onSaved={handleSaved}
              onCancel={() => setWizard({ mode: "hidden" })}
            />
          ) : selected ? (
            <SelectedAgent summary={selected} />
          ) : (
            <AgentCardsGrid
              agents={agents}
              onSelect={setSelectedId}
              onNewAgent={() => setWizard({ mode: "new" })}
              onEdit={handleEdit}
              onDelete={handleDelete}
            />
          )}
        </main>
      </div>
    </div>
  );
}

function SelectedAgent({ summary }: { summary: AgentSummary }) {
  const [card, setCard] = useState<AgentCard | null>(null);
  const [connection, setConnection] = useState<AgentConnection | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);

  useEffect(() => {
    setCard(null);
    setConnection(null);
    setCardError(null);
    let cancelled = false;
    (async () => {
      const [cardResult, connectionResult] = await Promise.allSettled([
        a2aApi.getCard(summary.id),
        a2aApi.connection(summary.id),
      ]);
      if (cancelled) return;
      if (cardResult.status === "fulfilled") setCard(cardResult.value);
      else setCardError(messageFromError(cardResult.reason));
      if (connectionResult.status === "fulfilled") setConnection(connectionResult.value);
    })();
    return () => {
      cancelled = true;
    };
  }, [summary.id]);

  return <ConversationView agent={summary} card={card} connection={connection} cardError={cardError} />;
}

function mostRecent(list: AgentSummary[]): AgentSummary | undefined {
  return [...list].sort((a, b) => Date.parse(b.lastUsedAt ?? b.createdAt) - Date.parse(a.lastUsedAt ?? a.createdAt))[0];
}

function messageFromError(err: unknown): string {
  if (err instanceof ApiError) return `${err.status}: ${err.message}`;
  if (err instanceof Error) return err.message;
  return String(err);
}
