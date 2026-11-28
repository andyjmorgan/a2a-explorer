#!/usr/bin/env bash
# Re-copies Fabric's chat components into src/vendor/fabric-chat/.
#
# There is no shared package: Fabric's components are copied file by file from
# src/frontend/src/shared/ of a Fabric checkout, keeping Fabric's directory layout so their
# relative imports resolve unchanged. Each copied file starts with a header naming the Fabric
# commit it came from.
#
#   scripts/sync-fabric-chat.sh                  # Fabric at ~/source/Fabric, ref origin/main
#   FABRIC_DIR=/path/to/Fabric FABRIC_REF=v1.2 scripts/sync-fabric-chat.sh
#
# Three kinds of file live in the vendor directory:
#   VERBATIM  copied byte for byte (after the header). This script overwrites them.
#   ADAPTED   Fabric files trimmed for A2A (rooms, comments, sharing, approvals and terminals
#             removed). Never overwritten: the script prints Fabric's upstream diff since the
#             commit in the file's header, to merge by hand, then bump the header.
#   SHIMS     tiny stand-ins for Fabric modules the A2A UI does not copy (type-only exports).
#             Not from Fabric; left alone.
set -euo pipefail

FABRIC_DIR="${FABRIC_DIR:-$HOME/source/Fabric}"
FABRIC_REF="${FABRIC_REF:-origin/main}"
SRC_PREFIX="src/frontend/src/shared"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="$ROOT/src/vendor/fabric-chat"

VERBATIM=(
  lib.ts
  lib/json.ts
  lib/theme.ts
  ui/Button.tsx
  ui/JsonViewer.tsx
  ui/Modal.tsx
  ui/PulseDots.tsx
  ui/StatusPill.tsx
  ui/Switch.tsx
  markdown/fences.tsx
  markdown/openFence.ts
  markdown/MermaidDiagram.tsx
  markdown/mermaidCache.ts
  agent/AgentMarkdown.tsx
  agent/CardParts.tsx
  agent/ThinkingCard.tsx
  agent/ToolCard.tsx
  agent/format.ts
  agent/shellTime.ts
  agent/starting.ts
  agent/status.tsx
  agent/tones.ts
  agent/types.ts
)

ADAPTED=(
  agent/TimelineView.tsx
  agent/AgentChat.tsx
)

if [[ "${1:-}" == "--list" ]]; then
  printf 'verbatim %s\n' "${VERBATIM[@]}"
  printf 'adapted  %s\n' "${ADAPTED[@]}"
  exit 0
fi

git -C "$FABRIC_DIR" fetch --quiet origin
COMMIT="$(git -C "$FABRIC_DIR" rev-parse "$FABRIC_REF^{commit}")"
echo "Fabric $FABRIC_REF = $COMMIT"

header() {
  echo "// Vendored from Fabric $SRC_PREFIX/$1 at $COMMIT."
  echo "// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md)."
}

changed=0
for rel in "${VERBATIM[@]}"; do
  out="$DEST/$rel"
  mkdir -p "$(dirname "$out")"
  tmp="$(mktemp)"
  { header "$rel"; git -C "$FABRIC_DIR" show "$COMMIT:$SRC_PREFIX/$rel"; } > "$tmp"
  # Only the commit in the header differs? Keep the file as it is.
  if [[ -f "$out" ]] && diff -q <(tail -n +3 "$out") <(tail -n +3 "$tmp") >/dev/null; then
    rm "$tmp"
    continue
  fi
  mv "$tmp" "$out"
  echo "updated  $rel"
  changed=1
done

for rel in "${ADAPTED[@]}"; do
  out="$DEST/$rel"
  base="$(sed -n 's/^\/\/ Adapted from Fabric .* at \([0-9a-f]\{40\}\)\..*/\1/p' "$out" | head -1)"
  if [[ -z "$base" ]]; then
    echo "adapted  $rel: no 'Adapted from Fabric … at <commit>.' header found" >&2
    exit 1
  fi
  if git -C "$FABRIC_DIR" diff --quiet "$base" "$COMMIT" -- "$SRC_PREFIX/$rel"; then
    continue
  fi
  echo
  echo "adapted  $rel changed upstream since ${base:0:12}; merge by hand, then update its header:"
  git -C "$FABRIC_DIR" --no-pager diff --stat "$base" "$COMMIT" -- "$SRC_PREFIX/$rel"
  echo "  git -C $FABRIC_DIR diff $base $COMMIT -- $SRC_PREFIX/$rel"
done

if [[ $changed -eq 0 ]]; then
  echo "verbatim files already match $COMMIT"
fi
