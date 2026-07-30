# ═══════════════════════════════════════════════════════════════════════════════
# SD STUDIO — KICKSTART PACKAGE
# Three assets needed before the first Claude Code session:
#   1. CLAUDE.md  (copy into repo root)
#   2. supabase/migrations/001_sd_studio_tables.sql  (run in Supabase SQL editor)
#   3. Sprint S0 prompt  (paste into Claude Code terminal)
# ═══════════════════════════════════════════════════════════════════════════════


━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
ASSET 1 — CLAUDE.md
Save as: CLAUDE.md in the sd-studio repository root
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

# SD Studio — CLAUDE.md

**Version:** 1.0  **Sprint baseline:** S0  **Last updated:** May 2026

This file is the architectural contract for every Claude Code session.
Read it completely before writing any code, creating any file, or running
any command. It supersedes any assumption or pattern from other projects.

---

## 1. Product Overview

SD Studio is a browser-based, no-code System Dynamics (SD) modelling tool.
It implements the Forrester-Sterman methodology — stocks, flows, auxiliaries,
constants, table functions, and feedback loops. Users build, validate, and
execute causal feedback models without writing code.

SD Studio is a sibling product to DES Studio (sparky100/Des-Studio).
It shares the same Supabase project, the same design tokens, the same LLM
proxy, and the same Cloudflare account. The simulation engine, schema, and
UI are entirely independent.

**Target user:** A strategy analyst, policy modeller, or operations researcher
who understands feedback systems but is not a software developer.

**Professional standard:** SD Studio is governed by the Studio Platform
Professional Readiness Standard v1.0. All architectural decisions must
support R1 (Numerical Accuracy), R2 (Reproducibility), R3 (Run Integrity),
R4 (Professional Output), and R5 (Modelling Scope Honesty).

---

## 2. Tech Stack

| Concern | Technology | Version |
|---------|-----------|---------|
| Frontend framework | React | 18.3.x |
| Build tool | Vite | 5.x |
| Canvas library | @xyflow/react | latest stable |
| Charts | Recharts | latest stable |
| Persistence | Supabase (PostgreSQL + Auth) | JS client v2 |
| Styling | Inline styles via tokens.js | — |
| Testing | Vitest | latest stable |
| Report generation | docx (npm) | latest stable |
| Deployment | Cloudflare Pages | — |

**No CSS framework. No Tailwind. No class components. No external state
management library (Zustand, Redux, etc.).**

---

## 3. File Structure

```
sd-studio/
├── CLAUDE.md                          ← This file — read every session
├── AGENTS.md                          ← Sprint log and decisions
├── README.md
├── .env.example
├── .gitignore
├── package.json
├── vite.config.js
├── index.html
│
├── src/
│   ├── engine/                        ← PURE JS ONLY — no React, no DOM, no Supabase
│   │   ├── index.js                   ← buildModel(modelJson, config) — only public interface
│   │   ├── integrator.js              ← Euler and RK4 integration loops
│   │   ├── delays.js                  ← DELAY1, DELAY3, SMOOTH, DELAY_FIXED
│   │   ├── equations.js               ← Recursive-descent expression parser and evaluator
│   │   ├── validator.js               ← validateModel(modelJson) → {errors[], warnings[]}
│   │   ├── distributions.js           ← mulberry32 PRNG + stochastic term samplers
│   │   └── loops.js                   ← Feedback loop detection (R/B labelling)
│   │
│   ├── ui/
│   │   ├── App.jsx                    ← Auth + three-view shell (Model/Execute/History)
│   │   ├── shared/
│   │   │   ├── tokens.js              ← SINGLE SOURCE OF TRUTH for all colours/spacing/fonts
│   │   │   └── DistPicker.jsx         ← Reused from DES Studio — distribution picker component
│   │   ├── editors/                   ← Forms Editor tabs (Stocks, Flows, Auxiliaries, etc.)
│   │   ├── visual-designer/           ← @xyflow/react canvas
│   │   └── execute/                   ← Execute view — charts, live canvas, AI panel
│   │
│   ├── db/
│   │   ├── supabase.js                ← Singleton Supabase client
│   │   └── models.js                  ← CRUD wrappers for sd_models, sd_runs, sd_scenarios
│   │
│   └── llm/
│       ├── prompts.js                 ← All prompt builder functions
│       └── apiClient.js               ← LLM API call via Supabase Edge Function proxy
│
├── supabase/
│   └── migrations/
│       └── 001_sd_studio_tables.sql   ← Source of truth for DB schema
│
├── tests/
│   ├── engine/                        ← Vitest tests for src/engine/ (node environment)
│   │   ├── benchmarks/
│   │   │   └── benchmark-register.test.js  ← CI gate — all 9 benchmarks
│   │   └── determinism.test.js        ← Same model+seed → bit-identical results
│   └── ui/                            ← Vitest tests for src/ui/ (jsdom environment)
│
└── docs/
    ├── sd-methodology.md              ← Forrester-Sterman reference
    ├── performance-envelope.md        ← Engine benchmarks and timing data
    └── decisions/                     ← ADR register (same format as DES Studio)
```

---

## 4. Three-Directory Separation — HARD RULE

This is the most important architectural constraint. It is never negotiated.

**src/engine/** — Pure JavaScript. ZERO dependencies on React, the DOM,
Supabase, or any browser API. The engine runs identically in the browser,
in a Web Worker, and in Node.js (for tests). If you find yourself importing
from React or Supabase inside src/engine/, stop and restructure.

**src/ui/** — React components only. ZERO simulation logic. All engine
access via `buildModel(modelJson, config)` only. All DB access via
`src/db/models.js` only. Never call Supabase directly from a UI component.

**src/db/** — Supabase CRUD wrappers only. ZERO simulation logic.
Every query filtered by user_id. Every table protected by RLS at the
database level, not just application level.

---

## 5. Engine Semantics — Read Before Touching src/engine/

### Integration methods
- **Euler:** S(t+DT) = S(t) + DT * f(S(t))  — first-order, fast
- **RK4:** Fourth-order Runge-Kutta — required for production models

### Evaluation order each time step
1. Evaluate auxiliaries in topological dependency order
2. Evaluate all flow equations
3. Update all stocks (Euler or RK4)
4. Apply nonNegative clamps
5. Sample stochastic terms if enabled (using mulberry32 PRNG)
6. Collect output snapshot

### Equation parser rules
- Recursive-descent parser ONLY
- NO eval(), NO new Function(), NO dynamic code execution — ever
- Parser used in BOTH validateModel() and the engine integrator
- One parser, one grammar, one test suite
- The parser lives in src/engine/equations.js

### PRNG rules
- mulberry32(seed) ONLY — same algorithm as DES Studio
- ZERO uses of Math.random() in src/engine/ — enforced by grep in CI
- Same model_json + seed + DT + integrationMethod → bit-identical time-series
- Seeded reproducibility enforced by tests/engine/determinism.test.js

### Delay implementations
- DELAY1(input, T): single first-order lag — stock with inflow=input, outflow=output/T
- DELAY3(input, T): three-stage pipeline — each stage DELAY1 with time T/3
- SMOOTH(input, T): alias for DELAY1 — use for information delays to signal intent
- DELAY_FIXED(input, T): conveyor stock — array of T/DT slots, FIFO

---

## 6. Model JSON Schema — Summary

The canonical model_json has these top-level fields:

```javascript
{
  id,           // UUID
  name,         // string
  description,  // string — used in AI prompts and report
  stocks,       // Stock[] — {id, name, units, initialEquation, nonNegative, description}
  flows,        // Flow[] — {id, name, units, equation, sourceStockId, destStockId, biflow}
  auxiliaries,  // Auxiliary[] — {id, name, units, equation, description}
  constants,    // Constant[] — {id, name, units, value, min, max, description}
  tableFunctions, // TableFunction[] — {id, name, inputVariableId, outputUnits, xyData, interpolation}
  causalLinks,  // CausalLink[] — {id, fromId, toId, polarity ('+' or '-'), delay ('none'|'short'|'long'), confidence (0-1, builder's confidence the link exists as specified — NOT evidence-backing strength, see backingLinks)}
  referenceModes, // ReferenceMode[] — {id, variableId, description, trendSketch} — behavior-over-time trend attached to a stock/flow/auxiliary/constant
  evidence,     // Evidence[] — {id, type ('data'|'literature'|'expert_judgment'|'anecdote'), description, source, strength (0-1), dateCaptured, lastVerified}
  assumptions,  // Assumption[] — {id, text, contested, confidence (0-1)} — SD model assumption records; distinct from the LLM's chat-facing "parameterGuesses" list in Describe mode (src/llm/prompts.js), which is not part of model_json at all
  backingLinks, // BackingLink[] — {id, recordType ('evidence'|'assumption'), recordId, targetType ('stock'|'flow'|'variable'|'causal_link'|'reference_mode'|'feedback_loop'), targetId} — generic polymorphic connector between an evidence/assumption record and any target element; see ADR-017. NOT named "annotations" — that field already means the unrelated sticky-note canvas nodes (ADR-008)
  backingLinkSettings, // object — {staleEvidenceMonths} — per-model evidence-staleness threshold, defaults to 12 if absent
  goals,        // Goal[] — {id, label, metric, target, operator}
  graph,        // object — Visual Designer layout only, no model logic
  experimentDefaults // {stopTime, dt, integrationMethod, warmupPeriod, seed, stochasticTerms}
}
```

Full schema defined in SD Studio Engineering Specification v1.0.

---

## 7. Run Record Schema — CRITICAL

The sd_runs table stores an IMMUTABLE snapshot of the model at execution time.
This is the most important requirement for professional use.

**model_snapshot** is a verbatim copy of the complete model_json at the moment
the run was initiated. It is NOT a foreign key. Once written, it NEVER changes.
This is enforced by a PostgreSQL trigger — not application logic.

Required immutable fields: model_snapshot, engine_version, prng_algorithm,
base_seed, experiment_config, results, narrative_text,
model_description_text, run_at.

Mutable fields (user can edit after the fact): run_label, notes, archived.

---

## 8. Benchmark Register — CI Gate

All 9 benchmarks in tests/engine/benchmarks/benchmark-register.test.js
must pass before ANY run result is presented to a user.

If any benchmark fails its tolerance, the Vitest suite fails.
The CI pipeline fails. No feature work proceeds on a failing benchmark build.

Benchmarks are documented in docs/performance-envelope.md with:
expected value, source, tolerance, current result, pass/fail status.

The benchmark register was populated in Sprint S0 with expected values
and sources BEFORE the engine was implemented. Current results are filled
in as Sprint S1 delivers them.

---

## 9. Validation Rules

validateModel(modelJson) runs synchronously before every run.
It returns { errors: string[], warnings: string[] }.
Errors block execution. Warnings require explicit user acknowledgement.

Blocking errors: missing equation, parse failure, undefined variable
reference, auxiliary cycle, invalid initial value (references another stock),
DT zero or negative.

Warnings (run proceeds with banner): missing units on any variable,
DT too large (> T/4 of shortest delay), orphaned variable,
unconnected stock.

---

## 10. Styling Rules

- ALL colours, font sizes, spacing values come from src/ui/shared/tokens.js
- NEVER hardcode a colour hex, font size, or spacing value in a component
- NEVER use a CSS class for styling — inline styles only
- tokens.js is the single source of truth — if a value is not in tokens.js,
  add it there first, then use the token

SD Studio colour tokens (add to tokens.js):
```javascript
// SD Studio primitives
sdStock:    { border: '#1A5276', fill: '#D6EAF8' },
sdFlow:     { border: '#1E8449', fill: '#D5F5E3' },
sdAux:      { border: '#784212', fill: '#FDEBD0' },
sdConstant: { border: '#555555', fill: '#F2F3F4' },
sdTable:    { border: '#6C3483', fill: '#F5EEF8' },
```

---

## 11. Environment Variables

```
VITE_SUPABASE_URL=         # Same project as DES Studio
VITE_SUPABASE_ANON_KEY=    # Same project as DES Studio
VITE_APP_NAME=SD Studio
VITE_ENGINE_VERSION=0.1.0  # Incremented manually on engine changes; stored in run records
```

All env vars are read at build time via import.meta.env.
Never use process.env in frontend code.

---

## 12. Common Commands

```bash
npm install          # Install dependencies
npm run dev          # Start Vite dev server (localhost:5173)
npm run build        # Production build to dist/
npm run preview      # Preview production build
npm test             # Run all Vitest tests
npm run test:engine  # Run engine tests only (node environment)
npm run test:ui      # Run UI tests only (jsdom environment)
npm run bench        # Run benchmark register only
```

The benchmark register MUST be run and pass before any sprint is marked
complete. Not just npm test — npm run bench specifically.

---

## 13. Do / Don't

### ALWAYS DO
- Read this file at the start of every session before writing any code
- Run npm run bench after any change to src/engine/
- Store model_snapshot verbatim in every run record — never a model_id reference
- Use mulberry32 for all random sampling — never Math.random()
- Use the same equations.js parser for both validation and engine evaluation
- Add every new colour/spacing value to tokens.js before using it
- Write a Vitest test for every new engine function before the function is used
- Update docs/performance-envelope.md when benchmark results change
- Update AGENTS.md at the end of every sprint with decisions made

### NEVER DO
- eval(), new Function(), or any dynamic code execution in src/engine/
- Import React, DOM APIs, or Supabase from src/engine/
- Call Supabase directly from a UI component (use src/db/models.js)
- Use Math.random() anywhere in src/engine/
- Hardcode colours, font sizes, or spacing values in components
- Use a CSS framework or CSS classes for styling
- Mark a sprint complete without running npm run bench
- Modify the engine without updating docs/performance-envelope.md
- Add a new variable type or equation function without a corresponding test
- Use a foreign key to sd_models where model_snapshot is required

---

## 14. Shared Assets with DES Studio

The following files are copied from DES Studio and kept in sync manually.
When DES Studio updates these, the same update must be applied to SD Studio.

- src/ui/shared/tokens.js (base tokens — SD extends, never replaces)
- src/ui/shared/DistPicker.jsx (distribution picker — reused verbatim)
- src/db/supabase.js (singleton client — identical)
- src/llm/apiClient.js (LLM proxy call — identical)
- Vitest configuration
- .gitignore

---

## 15. ADR Register

Architecture decisions are recorded in docs/decisions/ as markdown files
named ADR-NNN-title.md. Before making any architectural decision not
already covered by this file, check the ADR register first.
If the decision is new, create an ADR before implementing.

Format: Status, Context, Decision, Consequences.
Same format as DES Studio ADRs.


━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
ASSET 2 — SUPABASE MIGRATION SQL
Save as: supabase/migrations/001_sd_studio_tables.sql
Run in: Supabase SQL editor for your existing DES Studio project
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

-- SD Studio tables
-- Run against the existing DES Studio Supabase project.
-- Adds SD-specific tables without touching any DES Studio tables.
-- All tables prefixed sd_ to avoid any collision.

-- ─────────────────────────────────────────────────────────────────────────────
-- MODELS
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists sd_models (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references auth.users(id) on delete cascade not null,
  name        text not null default 'Untitled Model',
  description text not null default '',
  model_json  jsonb not null default '{}',
  is_public   boolean not null default false,
  tags        text[] not null default '{}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Auto-update updated_at on every save
create or replace function sd_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger sd_models_updated_at
  before update on sd_models
  for each row execute function sd_set_updated_at();

-- ─────────────────────────────────────────────────────────────────────────────
-- SCENARIOS
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists sd_scenarios (
  id          uuid primary key default gen_random_uuid(),
  model_id    uuid references sd_models(id) on delete cascade not null,
  user_id     uuid references auth.users(id) on delete cascade not null,
  name        text not null,
  overrides   jsonb not null default '{}',  -- constant overrides: {constantId: value}
  created_at  timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- RUNS
-- Critical: model_snapshot is the verbatim model JSON at run time.
-- Immutable fields are protected by the trigger below.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists sd_runs (
  id                    uuid primary key default gen_random_uuid(),
  model_id              uuid references sd_models(id) on delete cascade not null,
  user_id               uuid references auth.users(id) on delete cascade not null,

  -- IMMUTABLE FIELDS — protected by trigger, written once at run time
  model_snapshot        jsonb not null,     -- verbatim copy of model_json at run initiation
  engine_version        text not null,      -- e.g. '0.1.0' from VITE_ENGINE_VERSION
  prng_algorithm        text not null default 'mulberry32',
  base_seed             bigint not null,
  experiment_config     jsonb not null,     -- {stopTime, dt, integrationMethod, warmupPeriod, scenarioId, sensitivityConfig}
  results               jsonb,              -- complete time-series for all output variables; null while running
  narrative_text        text,               -- LLM narrative — stored at run completion
  model_description_text text,             -- LLM model description — stored at run completion
  run_at                timestamptz not null default now(),

  -- MUTABLE FIELDS — user may edit after run completes
  run_label             text not null default '',  -- auto-assigned if blank (see application logic)
  notes                 text not null default '',
  archived              boolean not null default false
);

-- Immutability trigger: prevents modification of protected fields after insert
create or replace function sd_runs_immutable_check()
returns trigger language plpgsql as $$
begin
  -- Allow updates to mutable fields only
  if (old.model_snapshot    is distinct from new.model_snapshot    or
      old.engine_version    is distinct from new.engine_version    or
      old.prng_algorithm    is distinct from new.prng_algorithm    or
      old.base_seed         is distinct from new.base_seed         or
      old.experiment_config is distinct from new.experiment_config or
      old.run_at            is distinct from new.run_at) then
    raise exception 'sd_runs: immutable fields (model_snapshot, engine_version, prng_algorithm, base_seed, experiment_config, run_at) cannot be modified after insert';
  end if;
  -- results, narrative_text, model_description_text may be updated
  -- once after insert (from null to value) but not subsequently changed
  if (old.results is not null and old.results is distinct from new.results) then
    raise exception 'sd_runs: results field cannot be modified after it has been set';
  end if;
  if (old.narrative_text is not null and old.narrative_text is distinct from new.narrative_text) then
    raise exception 'sd_runs: narrative_text cannot be modified after it has been set';
  end if;
  if (old.model_description_text is not null and old.model_description_text is distinct from new.model_description_text) then
    raise exception 'sd_runs: model_description_text cannot be modified after it has been set';
  end if;
  return new;
end;
$$;

create trigger sd_runs_immutability
  before update on sd_runs
  for each row execute function sd_runs_immutable_check();

-- ─────────────────────────────────────────────────────────────────────────────
-- ROW LEVEL SECURITY
-- ─────────────────────────────────────────────────────────────────────────────

alter table sd_models    enable row level security;
alter table sd_scenarios enable row level security;
alter table sd_runs      enable row level security;

-- sd_models policies
create policy "sd_models: owner full access"
  on sd_models for all using (auth.uid() = user_id);
create policy "sd_models: public read"
  on sd_models for select using (is_public = true);

-- sd_scenarios policies
create policy "sd_scenarios: owner full access"
  on sd_scenarios for all using (auth.uid() = user_id);

-- sd_runs policies
create policy "sd_runs: owner full access"
  on sd_runs for all using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- INDEXES
-- ─────────────────────────────────────────────────────────────────────────────

create index if not exists sd_models_user_id_idx    on sd_models(user_id);
create index if not exists sd_models_updated_at_idx on sd_models(updated_at desc);
create index if not exists sd_runs_model_id_idx     on sd_runs(model_id);
create index if not exists sd_runs_user_id_idx      on sd_runs(user_id);
create index if not exists sd_runs_run_at_idx       on sd_runs(run_at desc);
create index if not exists sd_scenarios_model_id_idx on sd_scenarios(model_id);


━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
ASSET 3 — SPRINT S0 CLAUDE CODE PROMPT
Paste into Claude Code terminal after repo is created and CLAUDE.md is in place.
Run this BEFORE any feature work. Do not skip S0.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Read CLAUDE.md completely before writing any code.

We are running Sprint S0 — Foundation. This sprint creates no simulation
features. Its sole purpose is to establish the correct project structure,
the benchmark register, the capability register, and the database schema
so that every subsequent sprint builds on solid ground.

S0 must be complete before S1 (engine implementation) begins.

─── TASK 1: Orientation ───────────────────────────────────────────────────────

Before writing any code, confirm in your response:
1. The three-directory separation rule (engine / ui / db) and what it means
2. The equation parser constraint (no eval, no new Function)
3. The PRNG constraint (mulberry32 only, no Math.random in engine)
4. The run record constraint (model_snapshot is a verbatim copy, not a FK)
5. The benchmark gate (npm run bench must pass before any sprint is complete)

─── TASK 2: Project Scaffold ──────────────────────────────────────────────────

Create the following folder structure and placeholder files with empty
exports. Do not implement any logic yet — just create the files so the
structure is visible and importable.

Folders:
  src/engine/
  src/ui/shared/
  src/ui/editors/
  src/ui/visual-designer/
  src/ui/execute/
  src/db/
  src/llm/
  tests/engine/benchmarks/
  tests/ui/
  supabase/migrations/
  docs/decisions/

Files (empty exports or placeholder content):
  src/engine/index.js         — export function buildModel(modelJson, config) { throw new Error('Not implemented') }
  src/engine/integrator.js    — empty export
  src/engine/delays.js        — empty export
  src/engine/equations.js     — empty export
  src/engine/validator.js     — export function validateModel(modelJson) { return { errors: [], warnings: [] } }
  src/engine/distributions.js — empty export with comment: // mulberry32 PRNG — no Math.random()
  src/engine/loops.js         — empty export
  src/db/supabase.js          — Supabase singleton client using VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
  src/db/models.js            — empty CRUD stubs for sd_models, sd_runs, sd_scenarios
  src/llm/prompts.js          — empty export stubs for all 7 prompt builders
  src/llm/apiClient.js        — empty export stub for callLLM()
  src/ui/shared/tokens.js     — SD Studio design tokens (colours, spacing, typography)
                                Include SD primitive colours: sdStock, sdFlow, sdAux, sdConstant, sdTable
                                (see CLAUDE.md Section 10 for values)
  docs/sd-methodology.md      — stub with heading: "# SD Studio — SD Methodology Reference"
  docs/performance-envelope.md — stub with benchmark register table (expected values filled in, current results: pending)
  docs/decisions/ADR-001-equation-parser.md — ADR recording the decision to use a recursive-descent
                                              parser with no eval(). Status: Accepted. Context: professional
                                              use requires no dynamic code execution. Decision: hand-written
                                              recursive-descent parser in equations.js. Consequences: safe,
                                              testable, auditable; slower to extend than eval-based approaches.

─── TASK 3: Benchmark Register ────────────────────────────────────────────────

Create tests/engine/benchmarks/benchmark-register.test.js

This file defines all 9 benchmarks. ALL tests must be skipped (test.skip)
for now — they will be unskipped as Sprint S1 implements each benchmark.
The file must exist and the structure must be correct so S1 can simply
unskip and implement.

Each test should have this structure:

  test.skip('Benchmark: [name] — [model description]', () => {
    // Expected: [value or description]
    // Source: [citation]
    // Tolerance: [±X%]
    //
    // Implementation: call buildModel() with the benchmark model_json,
    // run to completion, extract the relevant output, assert within tolerance.
    //
    // TODO: unskip and implement in Sprint S1
  })

Include all 9 benchmarks from Section 5 of the SD Studio Engineering
Specification:
  1. Exponential growth (RK4) — expected S(t) = e^(0.1t), tolerance ±0.5%
  2. Exponential growth (Euler) — expected S(t) = e^(0.1t), tolerance ±3%
  3. Exponential decay (RK4) — expected S(t) = 100e^(-0.1t), tolerance ±0.5%
  4. DELAY1 benchmark — expected F(1-e^(-t/T)), tolerance ±1%, source Sterman (2000) p.441
  5. DELAY3 vs DELAY1 timing — expected DELAY3 peak later and sharper, tolerance ±5% on timing
  6. Predator-prey stability — expected bounded oscillations, no blow-up, 200 time units
  7. Bass diffusion — expected peak period 6-8, saturation >95% by period 20, tolerance ±5%
  8. DT sensitivity — expected DT=0.1 within 0.5%, DT=1.0 within 2%
  9. Seeded reproducibility — expected bit-identical time-series, two runs same seed

Also create tests/engine/determinism.test.js with a skipped test:
  test.skip('Engine: same model + seed + config → bit-identical results', () => {
    // TODO: implement in Sprint S1 after buildModel() is available
  })

─── TASK 4: Capability Register ───────────────────────────────────────────────

Create docs/capability-register.md with this content:

# SD Studio — Capability Register v0.1
**Status date:** May 2026  **Engine sprint:** Pre-S1 (not yet implemented)

All statuses are Pending until Sprint S1 benchmarks pass.
Updated to accurate statuses before Sprint S7 exit gate.

| Scenario class | Status | Notes |
|---|---|---|
| Single-stock exponential growth/decay | ⏳ Pending benchmark | S1 benchmark |
| First- and third-order material delays | ⏳ Pending benchmark | S1 benchmark |
| Non-linear table function relationships | ⏳ Pending benchmark | Qualitative test only in v1.0 |
| Multi-stock feedback — reinforcing loops | ⏳ Pending benchmark | Bass diffusion benchmark S1 |
| Multi-stock feedback — balancing loops | ⏳ Pending benchmark | Predator-prey benchmark S1 |
| Scenario / parameter comparison | ⏳ Pending functional test | S4 |
| Sensitivity analysis (parameter sweep) | ⏳ Pending functional test | S4 |
| Stochastic SD (noise terms) | ~ Partial — planned | NORMAL/UNIFORM in equation language. No analytical benchmark in v1.0. |
| GIS / real-world geography | ✗ Not supported | Out of scope v1.0 |
| Agent-based extensions | ✗ Not supported | Use AB Studio |
| Hybrid DES/SD models | ✗ Not supported | Deferred post-maturity |

─── TASK 5: Package.json ──────────────────────────────────────────────────────

Create or update package.json with:
  - name: "sd-studio"
  - All dependencies: react, react-dom, @vitejs/plugin-react, vite,
    @xyflow/react, recharts, @supabase/supabase-js, docx
  - devDependencies: vitest, @vitest/ui, jsdom, @testing-library/react
  - scripts:
      "dev": "vite",
      "build": "vite build",
      "preview": "vite preview",
      "test": "vitest run",
      "test:engine": "vitest run tests/engine --environment node",
      "test:ui": "vitest run tests/ui --environment jsdom",
      "bench": "vitest run tests/engine/benchmarks --environment node"

─── TASK 6: Environment File ──────────────────────────────────────────────────

Create .env.example:
  VITE_SUPABASE_URL=https://your-project.supabase.co
  VITE_SUPABASE_ANON_KEY=your-anon-key-here
  VITE_APP_NAME=SD Studio
  VITE_ENGINE_VERSION=0.1.0

Create .gitignore including: node_modules/, dist/, .env, .env.local

─── TASK 7: AGENTS.md ─────────────────────────────────────────────────────────

Create AGENTS.md with this content:

# SD Studio — Sprint Log and Decisions

## Sprint S0 — Foundation
**Date:** [today's date]
**Status:** In progress

### Deliverables
- [ ] Project scaffold (folder structure + placeholder files)
- [ ] Benchmark register (all 9 tests, all skipped, expected values filled in)
- [ ] Capability register v0.1
- [ ] Supabase migration SQL (001_sd_studio_tables.sql) — confirm run against Supabase
- [ ] package.json with all dependencies
- [ ] .env.example
- [ ] AGENTS.md
- [ ] ADR-001 (equation parser decision)
- [ ] docs/performance-envelope.md (benchmark table, current results: pending)
- [ ] npm install succeeds
- [ ] npm run dev starts without errors
- [ ] npm run bench exits (all skipped — that is correct at S0)

### Exit gate
S0 is complete when ALL checklist items above are ticked.
S1 (Engine Core) does not begin until S0 exit gate is passed.

### Decisions made this sprint
(to be filled in as sprint progresses)

─── ACCEPTANCE CRITERIA ───────────────────────────────────────────────────────

S0 is complete when:

□ npm install completes without errors
□ npm run dev starts the Vite dev server at localhost:5173 without errors
□ npm run bench runs and exits (all tests skipped is the correct S0 state)
□ npm test runs and exits (all tests skipped is correct)
□ All placeholder files exist at the paths defined in CLAUDE.md
□ supabase/migrations/001_sd_studio_tables.sql exists with correct schema
□ tests/engine/benchmarks/benchmark-register.test.js exists with all 9 skipped tests
□ tests/engine/determinism.test.js exists with 1 skipped test
□ docs/capability-register.md exists with accurate v0.1 statuses
□ docs/performance-envelope.md exists with benchmark table (current results: pending)
□ docs/decisions/ADR-001-equation-parser.md exists
□ AGENTS.md updated with S0 decisions
□ No simulation logic has been written yet

Do not proceed to Sprint S1 until every box above is checked.
