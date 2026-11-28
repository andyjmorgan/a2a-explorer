// Vendored from Fabric src/frontend/src/shared/lib/theme.ts at aba164fcb6d45c59c582a448df34cad75d1bf927.
// Do not edit: re-run scripts/sync-fabric-chat.sh (see src/vendor/fabric-chat/README.md).
import { useSyncExternalStore } from 'react'

// Tracks the `.dark` class on <html> so widgets that are not styled through
// Tailwind (the JSON viewer, the xyflow canvas) can follow the theme.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  return () => observer.disconnect()
}

const isDark = () => document.documentElement.classList.contains('dark')

export function useIsDark() {
  return useSyncExternalStore(subscribe, isDark, () => true)
}
