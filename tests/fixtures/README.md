# Layout test fixtures

Four model_json documents, sized to give the Loop Canvas Layout ticket
series (see `layout-baseline.md` at the repo root) a small/mid/large
gradient to measure against, plus one purpose-built clinic for a kind the
other three happen to omit entirely (see `table-fn-clinic.json` below).
Each is a **raw import-shaped document** —
`graph.nodes: {}`, `causalLinks` either empty or partial — exactly the
shape a JSON paste/file import hands to `createFromJson` in
`ModelLibrary.jsx`. Anything that consumes a fixture and wants a laid-out,
fully-linked model should run it through `prepareNewModelJson`
(`src/ui/shared/prepareNewModelJson.js`), the same step a real import goes
through, rather than assuming the file already has positions or a complete
`causalLinks` array.

| File | ~vars | Notes |
|---|---|---|
| `small-predator-prey.json` | 10 | Lotka-Volterra predator-prey. 2 stocks, 4 flows, 0 auxiliaries, 4 constants. No `subModels` — a useful contrast case for anything that special-cases empty auxiliary/sub-model sets. Copied verbatim from `src/data/referenceModels.js`'s `ref-predator-prey` template. |
| `mid-saas-support.json` | 27 | Original fixture (not an existing template — no shipped template lands near "~25 vars"). A SaaS growth/support-load model: 3 stocks, 5 flows, 7 auxiliaries, 12 constants, 3 `subModels` (Growth, Support, Finance). Deliberately includes both single-consumer constants (candidates for Ticket 2's satellite treatment) and one two-consumer constant (`support_staff`, stays a full node) so later tickets have a small-scale case before UK Power. |
| `uk-power.json` | 77 | "UK Power: Firm vs Intermittent Pathway" — supplied by the user. 7 stocks, 10 flows, 23 auxiliaries, 37 constants, 4 `subModels`. The large fixture referenced throughout the ticket pack. (The ticket text's "64 vars" undercounts against the actual delivered file — 7+10+23+37 = 77; the baseline capture uses the real counts.) |
| `table-fn-clinic.json` | 14 | ADR-030's own fixture (Phase 4 on) — the three fixtures above all happen to contain **zero table functions**, so none of them could exercise laneLayout.js's own table-function placement (a regression this ADR fixes) or demonstrate a measured-size/chip-row divergence on that kind. 2 stocks, 2 flows, 3 auxiliaries, 5 constants, 2 `tableFunctions`, 2 `subModels` (Production, Demand) plus one deliberately ungrouped auxiliary. Also exercises: one auxiliary with TWO satellite constants docked under it (a 2-chip row), and two distinct cross-lane causal links sharing the same (Production, Demand) lane pair (edge bundling has something to actually group). Purpose-built, not edited from an existing fixture — regenerating `layout-baseline.md` must never silently rewrite an earlier phase's historical row. |
| `twelve-sector-city.json` | 72 | Original fixture for heuristic lane ordering (ADR-027's October 2026 amendment). 12 `subModels`, one per city sector, each a stock with an inflow, an outflow, a pressure auxiliary and two constants. The pressures chain sector to sector, with a few longer-range reads, and every list is in a scrambled sector order. It is the only fixture with more than 8 sub-models, so it is the only one that exercises the search beyond `MAX_PERMUTE_LANES`. Generated, not edited from another fixture. |

Loading a fixture in a test: `JSON.parse(readFileSync(...))` (Node) or a
static `import` (Vitest, which handles `.json` imports natively) — these
are plain data files, not JS modules with logic, unlike
`referenceModels.js`.
