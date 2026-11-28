import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "happy-dom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/main.tsx",
        "src/components/ui/**",
        "src/types/**",
        "src/**/*.test.{ts,tsx}",
        "src/test/**",
        // Fabric's verbatim copies (scripts/sync-fabric-chat.sh) are tested upstream; the
        // adapted TimelineView/AgentChat and the shims stay in.
        "src/vendor/fabric-chat/{lib.ts,lib/**,ui/**,markdown/**}",
        "src/vendor/fabric-chat/agent/{AgentMarkdown,CardParts,ThinkingCard,ToolCard,format,shellTime,starting,status,tones,types}.{ts,tsx}",
      ],
      thresholds: {
        lines: 90,
        statements: 90,
        branches: 85,
        functions: 90,
      },
    },
  },
});
