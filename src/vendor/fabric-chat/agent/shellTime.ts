// Vendored from Fabric src/frontend/src/shared/agent/shellTime.ts at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
// Time and label helpers for the shell command card and tool cards (docs/shape-stories.md).

import { useEffect, useState } from 'react'
import type { Heartbeat } from './ShellCommandCard'

/** Ticks once a second while `live`, so elapsed times move (the first tick within a second). */
export function useNow(live: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!live) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [live])
  return now
}

/**
 * How long a running call has run: from its latest heartbeat when there is one (it corrects the
 * local clock, which drifts across reloads and reconnects), else from when it started.
 */
export function elapsedMs(
  now: number,
  startedAt?: number,
  heartbeat?: Heartbeat,
): number | undefined {
  if (heartbeat) return heartbeat.seconds * 1000 + Math.max(0, now - heartbeat.at)
  return startedAt === undefined ? undefined : Math.max(0, now - startedAt)
}

/** 4_200 -> "4s", 75_000 -> "1m 15s": a ticking clock reads better without decimals. */
export function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000)
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
}

/** The first line of a command, for the collapsed card. */
export function oneLine(text: string): string {
  const line = text.split('\n').find((l) => l.trim()) ?? text
  return line.trim() + (text.trim().includes('\n') ? ' …' : '')
}
