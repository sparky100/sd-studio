# Layout test fixtures

Three model_json documents, sized to give the Loop Canvas Layout ticket
series (see `layout-baseline.md` at the repo root) a small/mid/large
gradient to measure against. Each is a **raw import-shaped document** —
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

Loading a fixture in a test: `JSON.parse(readFileSync(...))` (Node) or a
static `import` (Vitest, which handles `.json` imports natively) — these
are plain data files, not JS modules with logic, unlike
`referenceModels.js`.
