# TFI Cards

A Telugu cinema personality-based multiplayer card game built to deploy entirely on **Cloudflare's Free tier**.

> **Status:** Foundation / Initialization Milestone — establishes the workspace architecture, Cloudflare Worker + SQLite Durable Object room service, WebSocket Hibernation lifecycle, health check, WebSocket connectivity test, room creation/joining proof of concept, automated tests, and deployment configuration.

---

## Architecture

- **Frontend (`apps/web`)** — React, Vite, TypeScript, Tailwind CSS, React Router, Zustand, Framer Motion, Zod. Deployed as static assets on **Cloudflare Pages**.
- **Game Server (`apps/game-server`)** — **Cloudflare Worker** + **SQLite-backed Durable Object (`GameRoom`)** using the **WebSocket Hibernation API** and **Alarms** for inactivity/completed-game cleanup.
- **Shared Packages**:
  - `packages/shared-types` — Runtime-agnostic TypeScript types and strict Zod schemas for room codes, nicknames, HTTP payloads, and WebSocket messages.
  - `packages/game-engine` — Pure game rules and helpers (room code generation/validation, lifecycle timeouts, capacity constants).
  - `packages/movie-data` — Static Telugu cinema personality and movie starter dataset.

```text
tfi-cards/
├── apps/
│   ├── web/               # React + Vite frontend (Cloudflare Pages)
│   └── game-server/       # Cloudflare Worker + GameRoom Durable Object
├── packages/
│   ├── shared-types/      # Shared types & Zod validation schemas
│   ├── game-engine/       # Pure shared game logic & room helpers
│   └── movie-data/        # Static actor & movie starter data
├── e2e/                   # Playwright end-to-end smoke tests
├── playwright.config.ts
├── vitest.config.ts
├── tsconfig.base.json
└── package.json           # npm workspaces root
```

### Free-Tier & Engineering Design

- Uses **SQLite-backed Durable Objects** (`"new_sqlite_classes": ["GameRoom"]` in `apps/game-server/wrangler.jsonc`), which are supported on the **Cloudflare Workers Free plan**.
- Uses **WebSocket Hibernation** (`this.ctx.acceptWebSocket` + `serializeAttachment`) so idle connected rooms do not stay pinned in memory.
- Uses **Durable Object Alarms** to delete expired/empty/completed room storage (`EMPTY_ROOM_TIMEOUT_MS = 10m`, `INACTIVITY_TIMEOUT_MS = 30m`, `COMPLETED_GAME_CLEANUP_MS = 5m`).
- **No D1, PostgreSQL, MySQL, Firebase, Supabase, Docker, VPS, auth providers, or permanent player profiles.**
- Rooms use unique 6-character codes (excluding ambiguous `0`, `O`, `1`, `I`) and temporary nicknames scoped to the active WebSocket session.
- Server-authoritative state: every client message is strictly validated with Zod; clients cannot supply `playerId`, `isHost`, or fabricated game outcomes.

---

## API & WebSocket Endpoints

| Method / Path | Description |
| --- | --- |
| `GET /api/health` | Health check returning service name, environment, version, and timestamp. |
| `POST /api/rooms` | Allocates a unique 6-character room code and initializes a `GameRoom` Durable Object. |
| `GET /api/rooms/:code` | Returns non-mutating room summary (`404` if missing or expired). |
| `GET /ws/echo` | Stateless WebSocket ping/pong & echo test endpoint (does not allocate a DO room). |
| `GET /ws/rooms/:code?nickname=...` | Upgrades to WebSocket routed to the `GameRoom` Durable Object with Hibernation. |

---

## Local Development

### Prerequisites

- **Node.js 20+** (LTS recommended)
- **npm 10+**

> **Windows PowerShell note:** If `npm` fails with an execution policy error for `npm.ps1`, run `npm.cmd` and `npx.cmd` instead.

### 1. Install dependencies

```bash
npm install
```

### 2. Environment variables (optional for defaults)

- Frontend: copy `apps/web/.env.example` to `apps/web/.env.local` if you want to override `VITE_GAME_SERVER_URL` (defaults to `http://localhost:8787`).
- Worker: copy `apps/game-server/.dev.vars.example` to `apps/game-server/.dev.vars` to customize `ALLOWED_ORIGINS` locally.

### 3. Run the Worker and Frontend

In terminal 1 (Cloudflare Worker + local Durable Object):

```bash
npm run dev:server
```

In terminal 2 (React + Vite dev server):

```bash
npm run dev:web
```

Open `http://localhost:5173`. You can test:
1. Server health check (`/api/health`)
2. WebSocket echo ping (`/ws/echo`)
3. Creating and joining a room across two browser tabs using temporary nicknames

---

## Verification & Testing

```bash
# Typecheck all workspaces (strict TypeScript)
npm run typecheck

# Run unit & Worker routing tests (Vitest)
npm test

# Build frontend for production (apps/web/dist)
npm run build

# Dry-run Worker bundle validation (no Cloudflare account required)
npm run deploy:server:dry-run

# End-to-end smoke test (Playwright; install browser once with `npx playwright install chromium`)
npm run test:e2e
```

---

## Cloudflare Free-Tier Deployment Guide

No deployment is executed automatically from this repository until you connect your Cloudflare account.

### 1. Deploy the Game Server (Cloudflare Worker + Durable Object)

1. Sign in to Cloudflare via Wrangler:
   ```bash
   npx wrangler login
   ```
2. Update `apps/game-server/wrangler.jsonc`:
   - Under `env.production.vars.ALLOWED_ORIGINS`, set your actual Cloudflare Pages URL (and custom domain if any), comma-separated with no trailing slashes:
     ```jsonc
     "ALLOWED_ORIGINS": "https://your-project.pages.dev"
     ```
3. Deploy the Worker (production environment):
   ```bash
   npm run deploy:server
   ```
   Wait for Wrangler to print your deployed Worker URL (e.g. `https://tfi-cards-game-server.<your-subdomain>.workers.dev`).
4. Verify the deployed health check:
   ```bash
   curl https://tfi-cards-game-server.<your-subdomain>.workers.dev/api/health
   ```

> **Important:** Do not change `new_sqlite_classes` to `new_classes` in `wrangler.jsonc`; the Cloudflare Workers Free plan requires SQLite-backed Durable Objects.

### 2. Deploy the Frontend (Cloudflare Pages)

1. Push this repository to **GitHub**.
2. In the **Cloudflare Dashboard** → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Select the repository and configure build settings:
   - **Framework preset:** Vite
   - **Root directory:** `/` (repository root, because npm workspaces resolve `@tfi-cards/*` from root)
   - **Build command:** `npm run build`
   - **Build output directory:** `apps/web/dist`
4. Add environment variable under **Settings → Environment variables** (Production and Preview):
   - `VITE_GAME_SERVER_URL` = `https://tfi-cards-game-server.<your-subdomain>.workers.dev`
5. Deploy! `apps/web/public/_redirects` configures SPA routing (`/* /index.html 200`) so direct links like `/room/AB23CD` resolve properly.
6. After Pages assigns your live URL (e.g. `https://tfi-cards.pages.dev`), make sure it matches `ALLOWED_ORIGINS` in `apps/game-server/wrangler.jsonc` and redeploy the Worker if changed.

---

## Remaining Manual Setup

- Connect a GitHub remote and push the repository.
- Log into a Cloudflare account (`npx wrangler login`).
- Deploy `apps/game-server` (`npm run deploy:server`, which targets `--env production`) and confirm `/api/health`.
- Create the Cloudflare Pages project pointing to this repo with `VITE_GAME_SERVER_URL` set to the deployed Worker URL.
- Update `ALLOWED_ORIGINS` in `apps/game-server/wrangler.jsonc` if your Pages subdomain differs from `https://tfi-cards.pages.dev`.
