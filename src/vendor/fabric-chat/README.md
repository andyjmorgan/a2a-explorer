# Fabric chat components

The conversation view is built from [Fabric](https://github.com/andyjmorgan/Fabric)'s chat
components. Fabric has no shared package, so the files are copied from
`src/frontend/src/shared/` of a Fabric checkout into this directory. Fabric's layout is kept
(`agent/`, `markdown/`, `ui/`, `lib*`), so the files' relative imports work unchanged.

Re-copy them with:

```bash
scripts/sync-fabric-chat.sh                      # Fabric at ~/source/Fabric, ref origin/main
FABRIC_DIR=… FABRIC_REF=… scripts/sync-fabric-chat.sh
scripts/sync-fabric-chat.sh --list               # what is copied
```

The first line of every copied file names the Fabric commit it came from.

## What is here

| Kind | Files | The sync script |
|---|---|---|
| Verbatim | `lib.ts`, `lib/json.ts`, `lib/theme.ts`; `ui/` Button, JsonViewer, Modal, PulseDots, StatusPill, Switch; `markdown/` fences, openFence, MermaidDiagram, mermaidCache; `agent/` AgentMarkdown, CardParts, ThinkingCard, ToolCard, format, shellTime, starting, status, tones, types | overwrites them |
| Adapted | `agent/TimelineView.tsx`, `agent/AgentChat.tsx` | never overwrites them; prints Fabric's upstream diff since the commit in their header, to merge by hand |
| Shims (not Fabric's) | `agent/timeline.ts`, `agent/ShellCommandCard.ts`: type-only stand-ins for Fabric modules that are not copied | leaves them alone |

The adapted files drop what A2A has no use for: rooms (presence, drafts, pointers, awareness),
comments and highlights, sharing, approvals, terminals (ShellCommandCard), web-search, git, PR
and file chips, sub-agent threads and side panels. They render the A2A conversation model in
`src/features/conversation/model.ts`.

`StatusPill` only knows Fabric's sandbox words (ready, failed, warm), so A2A task states use
`src/features/conversation/TaskStatePill.tsx`, which has the same markup and uses Fabric's tones.

Do not edit the verbatim files. Change Fabric and sync, or move the file to "adapted" in the
script and record why in its header.
