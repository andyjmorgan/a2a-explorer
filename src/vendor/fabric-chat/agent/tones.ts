// Vendored from Fabric src/frontend/src/shared/agent/tones.ts at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
import type { AgentNodeStatus } from './timeline'

// Status colours follow StatusPill: cyan = working, emerald = done, red =
// failed, amber = stopped/warning. Text steps down a shade in light mode so it
// stays readable on white.

export type Tone = 'running' | 'success' | 'danger' | 'warning' | 'neutral' | 'thinking'

export const TONES: Record<Tone, { border: string; bg: string; text: string; dot: string }> = {
  running: {
    border: 'border-accent/30',
    bg: 'bg-accent/5',
    text: 'text-accent-strong dark:text-accent',
    dot: 'bg-accent',
  },
  success: {
    border: 'border-success/25',
    bg: 'bg-success/5',
    text: 'text-success-strong dark:text-success',
    dot: 'bg-success',
  },
  danger: {
    border: 'border-danger/30',
    bg: 'bg-danger/5',
    text: 'text-danger-strong dark:text-danger',
    dot: 'bg-danger',
  },
  warning: {
    border: 'border-warning/30',
    bg: 'bg-warning/5',
    text: 'text-warning-strong dark:text-warning',
    dot: 'bg-warning',
  },
  neutral: {
    border: 'border-[var(--border)]',
    bg: 'bg-[var(--elevated)]/40',
    text: 'text-[var(--muted-foreground)]',
    dot: 'bg-[var(--muted-foreground)]',
  },
  thinking: {
    border: 'border-plum/25',
    bg: 'bg-plum/5',
    text: 'text-plum-strong dark:text-plum',
    dot: 'bg-plum',
  },
}

export const NODE_TONE: Record<AgentNodeStatus, Tone> = {
  running: 'running',
  completed: 'success',
  failed: 'danger',
  stopped: 'warning',
  idle: 'neutral',
}
