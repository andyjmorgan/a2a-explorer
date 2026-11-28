<p align="center">
  <img src="public/brand/am-ai-sage-light.svg" alt="andrewmorgan.ai" width="96" />
</p>

<h1 align="center">A2A UI</h1>

<p align="center">
  A web client for the <a href="https://a2a-protocol.org">A2A (Agent-to-Agent) protocol</a>: A2A 1.0, with 0.3 agents through the SDK's compat client.<br/>
  Log in, save your A2A agents, and chat with them.
</p>

<p align="center">
  <a href="https://a2aui.andrewmorgan.ai">Try the live playground</a>
</p>

---

A2A UI was called A2A Explorer and lived at `a2a-explorer.donkeywork.dev`; that host now 301s here. Code identifiers (the `DonkeyWork.A2AExplorer.*` projects, the `a2a-explorer` image, Keycloak client and Kubernetes names) keep the old name.

## Features

- Keycloak login (confidential PKCE client against `auth.donkeywork.dev`, realm `Agents`).
- Per-user saved agents — name, base URL, optional auth header. Auth values encrypted at rest via `pgcrypto`.
- First-party REST surface at `/api/v1/agents/*` — the browser never talks to an external A2A agent directly. The backend owns every A2A call through the official [`A2A`](https://www.nuget.org/packages/A2A) SDK (1.0.0-preview4, A2A 1.0 on the wire).
- Per agent, the protocol comes from its card: an interface whose `protocolVersion` is 0.3 (or an older card shape) goes through `A2A.V0_3Compat`; everything else is A2A 1.0 (JSON-RPC or HTTP+JSON, in the card's order).
- Streaming (SSE relayed by the backend), `GetTask`, `ListTasks` by `contextId`, `CancelTask` and `SubscribeToTask`. The current conversation is remembered per agent in the browser, so a closed tab reattaches to a running task.
- Each conversation shows its `contextId` and its tasks. **New conversation** sends no `contextId`.
- Card discovery tries the agent URL's own path first (`{url}/.well-known/agent-card.json`), then the host root (`/.well-known/agent-card.json`, then the legacy `/.well-known/agent.json`).
- The conversation view is built from Fabric's chat components (`src/vendor/fabric-chat`, see its README).
- SSRF-validated outbound `HttpClient` (HTTPS-only, no private/link-local/loopback addresses).
- Per-user rate limit (60/min) on outbound endpoints.

## Fabric agents

Each published Fabric actor is an A2A agent at `https://fabric.andrewmorgan.ai/a2a/{agentSlug}`, with its card at `/a2a/{agentSlug}/.well-known/agent-card.json`.

- **Auth:** a Fabric access key (`fab_…`, `api-write` scope) as a bearer token. The wizard reads the card's HTTP Bearer scheme and stores `Authorization: Bearer fab_…` as the agent's (encrypted) header.
- **`contextId`** is the Fabric swarm id. It stays valid until the swarm has been idle for 24 h.
- **One task at a time:** each task is one orchestrator turn. Fabric refuses a second message while a turn runs unless it carries that task's `taskId`; the chat shows the refusal with **Send to the running task** and **Cancel the running task**.
- **Rich progress:** when the card declares an extension URI in `capabilities.extensions` and a `statusUpdate.metadata` entry under that URI has a known shape, it renders as tool, thinking and sub-agent cards; otherwise the plain `status.message` text shows. Accepted payloads (one object, or `{ "events": [...] }`):

  ```jsonc
  { "kind": "toolUse",    "id": "…", "name": "mcp__server__tool", "input": { } }
  { "kind": "toolResult", "id": "…", "content": "…", "isError": false }
  { "kind": "thinking",   "text": "…", "done": false }
  { "kind": "agentSpawn" | "agentStatus", "name": "…", "status": "running", "description": "…" }
  ```

  Fabric's A2A core PR has not fixed its extension URI or payload yet; this is the shape the UI expects.

## Stack

- **Frontend** — React 19, Vite 8, Tailwind CSS 4, shadcn/ui primitives on the andrewmorgan.ai brand tokens (sage, IBM Plex Sans/Mono, light and dark; the same CSS variables as Fabric), Zustand, react-router-dom v7.
- **Backend** — .NET 10, ASP.NET Core, EF Core + PostgreSQL + pgcrypto, JWT bearer against Keycloak. Modular monolith layout (Api/Contracts/Core per feature) matching the sibling [DonkeyWork-Agents](https://github.com/andyjmorgan/DonkeyWork-Agents) project.
- **Auth** — Keycloak via backend-brokered OAuth2 PKCE. Tokens flow to the SPA in a URL fragment; backend validates JWTs and populates a scoped `IIdentityContext` consumed by services and the EF query filter.

## Dev loop

Three processes: postgres, the .NET backend, and Vite.

```bash
# 1. Start postgres with pgcrypto preloaded.
docker compose up -d postgres

# 2. Start the .NET backend (port 5050). First boot runs EF migrations.
cd backend
dotnet run --project src/DonkeyWork.A2AExplorer.Api

# 3. In another terminal, start Vite (port 5199). Proxies /api/* → :5050.
pnpm install
pnpm dev
```

Open <http://localhost:5199>. You'll land on the login page; click through Keycloak, save an agent, chat.

### Backend configuration

Copy `backend/src/DonkeyWork.A2AExplorer.Api/appsettings.json` to `appsettings.Development.json` (gitignored) and fill in secrets. Minimum shape:

```jsonc
{
  "Persistence": {
    "ConnectionString": "Host=localhost;Port=5433;Database=a2a_explorer;Username=a2a_explorer;Password=a2a_explorer_dev"
  },
  "Keycloak": {
    "Authority": "https://auth.donkeywork.dev/realms/Agents",
    "Audience": "a2a-explorer",
    "ClientId": "a2a-explorer",
    "ClientSecret": "<from Keycloak Admin>",
    "FrontendUrl": "http://localhost:5199",
    "RequireHttpsMetadata": true
  },
  "Security": {
    "CredentialEncryptionKey": "<any string, 16+ chars — used by pgcrypto>"
  }
}
```

All values are env-var overridable (`Keycloak__ClientSecret=...`, `Persistence__ConnectionString=...`, etc.).

### Keycloak client

A2A UI needs a confidential OIDC client in the Keycloak realm you sign into:

- Client ID: `a2a-explorer`
- Access type: confidential (client secret)
- Standard flow: on; Direct access grants / implicit / service accounts: off
- PKCE: `S256`
- Valid redirect URIs: `http://localhost:5050/api/v1/auth/callback`, `https://a2aui.andrewmorgan.ai/api/v1/auth/callback`
- Web origins: `http://localhost:5199`, `https://a2aui.andrewmorgan.ai`

## Tests

Backend unit + module tests:

```bash
cd backend
dotnet test A2AExplorer.slnx --filter "FullyQualifiedName!~Integration.Tests"
```

The `*Core.Tests` that exercise pgcrypto spin up a throwaway PostgreSQL container via [Testcontainers](https://dotnet.testcontainers.org/) — Docker must be running.

Frontend:

```bash
pnpm test           # vitest, one-shot
pnpm test:coverage  # with coverage gate (90% lines / 80% branches)
```

## Docker

Single container, frontend + backend + static assets:

```bash
docker build -t a2a-explorer .
docker run -p 8080:8080 \
  -e Persistence__ConnectionString="..." \
  -e Keycloak__Authority="https://auth.donkeywork.dev/realms/Agents" \
  -e Keycloak__Audience="a2a-explorer" \
  -e Keycloak__ClientId="a2a-explorer" \
  -e Keycloak__ClientSecret="..." \
  -e Keycloak__FrontendUrl="https://a2aui.andrewmorgan.ai" \
  -e Security__CredentialEncryptionKey="..." \
  a2a-explorer
```

The app runs on `http://+:8080`. Put a TLS terminator in front for production.

Images are published to `ghcr.io/andyjmorgan/a2a-explorer` on every push to main.

## Testing against a mock agent

The SSRF guard refuses localhost and private addresses, so a local mock has to be reachable by a public-looking name: run it on the same Docker network as the API container (for example as a compose service named `mocka2a`) and save it as `http://mocka2a:8080`. `a2acli`'s `internal/mocka2a` is an A2A 1.0 mock whose behaviour is keyed by the message text (`task:3:done`, `input:question`, `artifact:x`, …).
