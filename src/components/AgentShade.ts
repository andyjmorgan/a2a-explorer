// Twelve named shades the user can pick for an agent's icon.
// Centralised here so AgentCardsGrid, AgentsSidebar, ChatPanel header, and the
// wizard preview all stay in lockstep.

export type AgentShadeId =
  | "cyan"
  | "blue"
  | "violet"
  | "fuchsia"
  | "pink"
  | "rose"
  | "red"
  | "amber"
  | "lime"
  | "emerald"
  | "teal"
  | "slate";

export interface AgentShade {
  id: AgentShadeId;
  label: string;
  /** Tailwind classes producing the gradient. */
  gradient: string;
  /** Tailwind class for a glow shadow that matches the shade. */
  glow: string;
}

// Flat, desaturated tones from the andrewmorgan.ai palette (sage first): colour tells agents
// apart, it is not decoration. The ids predate the rebrand and are stored per agent, so they
// stay; the labels and colours are the brand's.
export const AGENT_SHADES: readonly AgentShade[] = [
  { id: "cyan", label: "Sage", gradient: "from-[#4f735d] to-[#5d8169]", glow: "" },
  { id: "blue", label: "Slate blue", gradient: "from-[#496f8f] to-[#557b9a]", glow: "" },
  { id: "violet", label: "Plum", gradient: "from-[#7a5c85] to-[#866991]", glow: "" },
  { id: "fuchsia", label: "Heather", gradient: "from-[#8a5a78] to-[#966784]", glow: "" },
  { id: "pink", label: "Dusk rose", gradient: "from-[#9c6277] to-[#a86e83]", glow: "" },
  { id: "rose", label: "Brick", gradient: "from-[#a94e52] to-[#b45b5f]", glow: "" },
  { id: "red", label: "Rust", gradient: "from-[#9b5a43] to-[#a6664f]", glow: "" },
  { id: "amber", label: "Ochre", gradient: "from-[#9a6b2f] to-[#a6783c]", glow: "" },
  { id: "lime", label: "Olive", gradient: "from-[#6f7f45] to-[#7b8b51]", glow: "" },
  { id: "emerald", label: "Pine", gradient: "from-[#39755c] to-[#458168]", glow: "" },
  { id: "teal", label: "Lagoon", gradient: "from-[#3f7a7a] to-[#4b8686]", glow: "" },
  { id: "slate", label: "Graphite", gradient: "from-[#56635d] to-[#626f69]", glow: "" },
];

export const DEFAULT_SHADE: AgentShadeId = "cyan";

export function shadeOf(id: AgentShadeId | string | null | undefined): AgentShade {
  return AGENT_SHADES.find((s) => s.id === id) ?? AGENT_SHADES[0];
}
