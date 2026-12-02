# Loop

Browser-based, no-code System Dynamics modelling tool implementing the Forrester-Sterman methodology.

Deploy test

## Getting Started

```bash
npm install
cp .env.example .env  # edit with your Supabase credentials
npm run dev
```

## Tech Stack

- React 18 + Vite 8
- @xyflow/react for visual canvas
- Recharts for charts
- Supabase for persistence
- Vitest for testing

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server (localhost:5173) |
| `npm run build` | Production build |
| `npm run preview` | Preview production build |
| `npm test` | Run all tests |
| `npm run test:engine` | Run engine tests (node) |
| `npm run test:ui` | Run UI tests (jsdom) |
| `npm run bench` | Run benchmark register |

## Architecture

See [Claude.md](Claude.md) for the full architectural contract.

Key constraint: **three-directory separation** — `src/engine/` (pure JS), `src/ui/` (React only), `src/db/` (Supabase CRUD only).

## Where things are

| Looking for | Go to |
|---|---|
| **The plan** — what is being built, in what order, and why | **[docs/PLAN.md](docs/PLAN.md)** |
| What Loop can actually do | [docs/capability-register.md](docs/capability-register.md) |
| What shipped, and the decisions behind it | [AGENTS.md](AGENTS.md) |
| The architectural contract | [Claude.md](Claude.md) |
| Architectural decisions (ADRs) | [docs/decisions/](docs/decisions/) |
