# TFI Cards — Local Development Guide

Run the frontend (Vite), Cloudflare Worker, and SQLite-backed `GameRoom` Durable Object entirely on your Windows PC — **no Cloudflare deployment, no remote data, and no secrets required.**

## Requirements

- **Node.js** `>= 20.0.0` (verified on `v26.15.1` LTS)
- **npm** `>= 10.0.0` (verified on `11.21.3`)

> **Windows PowerShell tip:** Execution policy may block `npm.ps1`. Use **`npm.cmd`** and **`npx.cmd`** in PowerShell (or run commands in Command Prompt / Git Bash).

## 1. Initial Setup

```powershell
cd C:\codebase\new_projects\tfi-cards
npm.cmd ci
```

Optional local overrides (defaults work out of the box):
- Frontend: copy `apps/web/.env.example` → `apps/web/.env.local` (defaults to `http://localhost:8787`, or set `http://127.0.0.1:8787`).
- Worker: copy `apps/game-server/.dev.vars.example` → `apps/game-server/.dev.vars` to customize `ALLOWED_ORIGINS` locally without touching `wrangler.jsonc`.

## 2. Start Local Development

### Both frontend & backend together (recommended)

```powershell
npm.cmd run dev
```

Starts `wrangler dev --local` (Worker + local SQLite Durable Object) and `vite` (React frontend) concurrently with prefixed `[server]` and `[web]` logs.

### Individual services (optional)

```powershell
# Terminal 1 — Cloudflare Worker + local SQLite Durable Object
npm.cmd run dev:server

# Terminal 2 — React + Vite frontend
npm.cmd run dev:web
```

### Stop services

Press **`Ctrl+C`** in the terminal. `scripts/dev.mjs` cleans up both child process trees (`taskkill /T /F` on Windows) so port `8787` is released cleanly.

## 3. Local URLs

| Service / Route | URL |
| --- | --- |
| Game Homepage | `http://localhost:5173/` |
| Dev Verification Dashboard | `http://localhost:5173/dev01` |
| Room Lobby (direct deep-link works) | `http://localhost:5173/room/<CODE>` |
| Worker Health Check | `http://127.0.0.1:8787/api/health` |
| Stateless WebSocket Echo Test | `ws://127.0.0.1:8787/ws/echo` |

## 4. Test Multiplayer Locally (Two Browser Tabs)

1. Start both services with `npm.cmd run dev`.
2. Open `http://localhost:5173/dev01` and confirm:
   - **Server Health Check** shows `Online · tfi-cards-game-server (development)`.
   - Click **Test WS** → confirms `Connected · Pong received in X ms`.
3. Open `http://localhost:5173/` in **Tab A**:
   - Click **Play Free Online**, enter a temporary nickname (e.g. `NTRFan`), click **Create Room**.
   - Note the 6-character room code (e.g. `AB23CD`) and confirm you appear with the **Host** badge.
4. Open `http://localhost:5173/` (or `http://localhost:5173/room/AB23CD` directly) in **Tab B**:
   - Enter a **different** temporary nickname (e.g. `MegaFan`) and join the same room code.
5. Verify in both tabs:
   - Both players appear live in the player list.
   - Click **Ping Room** → displays round-trip latency (`Server pong`).
   - Refresh `/room/<CODE>`, `/dev01`, and `/` directly → no 404s.
   - Close Tab A (Host) → confirm Tab B is reassigned **Host** automatically.

> **Current status:** Room creation, joining, live participant sync, host reassignment, ping/pong, and alarm-based cleanup are live locally. Full turn-based card gameplay is not yet implemented.

## 5. Local vs. Production Separation

| Setting | Local (`wrangler dev --local`) | Production (Cloudflare) |
| --- | --- | --- |
| Worker environment | Top-level (`ENVIRONMENT="development"`) | `--env production` (`ENVIRONMENT="production"`) |
| Worker URL | `http://127.0.0.1:8787` | `https://tfi-cards-game-server-production.<subdomain>.workers.dev` |
| Frontend URL | `http://localhost:5173` | `https://tfi-cards.pages.dev` |
| `ALLOWED_ORIGINS` | `localhost:5173`, `127.0.0.1:5173`, `localhost:4173`, `127.0.0.1:4173` | `https://tfi-cards.pages.dev` (in `env.production.vars`) |
| Durable Object storage | Local SQLite files under `.wrangler/` (gitignored) | Cloudflare production SQLite DO namespace |

Local testing **never** reads from or writes to production Durable Objects.

## 6. Checks & Validation Commands

```powershell
npm.cmd run data:validate --workspace=@tfi-cards/movie-data
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

## 7. Troubleshooting

- **`npm.ps1 cannot be loaded`:** Run `npm.cmd` / `npx.cmd` instead of `npm` / `npx`.
- **Health check fails / `Failed to fetch` on Windows:** Check whether `localhost:8787` resolved to IPv6 `::1` while Wrangler bound IPv4 `127.0.0.1`. Set `VITE_GAME_SERVER_URL=http://127.0.0.1:8787` in `apps/web/.env.local` and restart `dev:web`.
- **`403 ORIGIN_FORBIDDEN`:** Open the frontend at `http://localhost:5173` (or `http://127.0.0.1:5173`), or add your custom local port to `apps/game-server/.dev.vars`.
- **Port `8787` or `5173` already in use:** Stop the previous `node` / `workerd` process (`Get-Process node, workerd -ErrorAction SilentlyContinue`), or change `--port` in `scripts/dev.mjs`.
- **Room not found after restarting Wrangler:** Local DO state persists in `.wrangler/state/`, unless expired by the 10m empty / 30m inactivity alarm.
