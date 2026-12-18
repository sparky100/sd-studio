# The plan — where the work is

*Status at 2026-12-17, checked against `main` at `0433bc8` (PRs up to #469,
none open). The previous version of this page was a snapshot from
2026-10-21 and is superseded.*

**Owner:** Simon Parkinson (`@sparky100`). The owner sets the order and says
when something is done; this page records where things stand and what has
been decided.

## The documents

| Document | What it is |
|---|---|
| **This page** | **The live plan**: what is done, what is decided, what is open, and what is next. |
| [reviews/2026-10/README.md](reviews/2026-10/README.md) | The October 2026 review's plan: the decision register (D1–D12) and the seven phases (0–6). **The baseline this page tracks against.** Its own status tables are a record from 2026-10-21. |
| [reviews/2026-10/competitive-assessment.md](reviews/2026-10/competitive-assessment.md) | The assessment behind it: CA-01…CA-20, ADV-01…ADV-12, the feature matrix. Competitor claims dated 2026-10-20. |
| [capability-register.md](capability-register.md) | What Loop can actually do, written from the code. **Still dated 20 October 2026**: it needs a refresh (see Next). |
| [../AGENTS.md](../AGENTS.md) | The sprint log: what shipped, what was decided, and why, newest first. |
| [decisions/](decisions/) | The ADR register (up to ADR-051). |
| [../DEPLOY.md](../DEPLOY.md) | Running your own copy of Loop. |
| [reviews/2026-08/README.md](reviews/2026-08/README.md) | The August 2026 review. **Superseded**; every headline gap in it has shipped. |

## What has happened since 2026-10-21

About 280 PRs (#186–#469). Roughly a third followed the October plan; the
rest came out of using Loop on real models (the UK electricity supplier, the
heat pumps demonstrator, the population and pensions work), which is the way
of working D12 asked for. The main streams:

- **Publishing** (#186–#200, #210–#212, #328–#344, #367, #428): the published
  simulator, cases, the case comparison, headline numbers, event bands,
  precomputed runs, a consolidated segment view, PDFs.
- **Understanding a model** (#183–#185, #286–#297, #316–#321, #327–#330,
  #440–#447, #449, #460–#467): the Explain panel and Ask, then the dependency
  view: both directions, sub-model boundaries, one loop on its own, loops
  through a variable, one loop code everywhere.
- **Loop dominance** (#203–#208, #214–#216, #377–#381, #396–#400, #412–#413,
  #416, #422): every loop found and scored, subscripted models, polarity by
  link, the loop in charge during replay.
- **Trusting a model** (#193, #231–#233, #255, #276, #287–#289, #345–#353,
  #374–#376, #405, #427, #469): the model's own tests, sub-model tests, the
  assessor (Sound, Robust, Substantiated, Readable), the DT assessment,
  ringing judged by DT, equation units against declared units.
- **Sub-models** (#217–#233, #237, #431): declared ports, testing a sub-model
  on its own, Run opening a box without changing Design.
- **Engine** (#199, #349, #361–#364, #406, #408–#410, #421): per-model
  caching, subscripted runs ~15× faster, compiled closures, the scope built
  once per run, the worker kept between runs; stochastic parity with
  Stella/Vensim (pink noise, per-run noise), `stopWhen`, RAMP's end argument.
- **Interchange** (#368, #403): XMILE import and export gaps filled (ADR-048):
  Stella names, functions, modules, macros on import, arrays of any dimension.
- **Collaboration** (#355–#359, #371–#372): comments on model elements and
  proposals (a scenario with a status), with a review screen (ADR-045/046).
- **AI building** (#258–#285, #298, #365, #404, #450, #458): Describe and
  Interview reliability, element kinds, a prompt pack that says what a good
  model looks like.
- **Canvas and layout** (#234–#243, #306–#315, #322–#326, #451–#457, #466).
- **Templates** (#373, #414–#420): checked, documented, tagged, five new.
- **MCP** 0.4 → **0.8.86**: 26 tools, kept current by CI.
- **Self-hosting** (#468): `DEPLOY.md`, platform SQL and a Loop-only AI proxy.

## The October plan, phase by phase

| Phase | Done | Not done |
|---|---|---|
| **0 Trust layer** | All: Reproduce Run, run notes and archive, paging and search, CI, unit registry and conversion (#180, #182) | — |
| **1 Deliverable** | Report, PDF, diagram export, model documentation with evidence; published simulator, cases, case comparison | Hosted dashboard beyond the iframe snippet; version diff in the app (the MCP's `loop_diff_models` compares two files); publish as template and public gallery (D8) |
| **2 Comprehension** | All four slices, then the dependency view on top | — |
| **3 Platform** | `loop_explain`, `loop_assert_model`, `loop_document`, `loop_diff_models`; XMILE export asymmetry closed (CA-13) | Hosted MCP with OAuth; HTTP run API; Excel and external data (**ADR-047 is designed, still Proposed, no code**); Python export; `loop_trace_causes`, `loop_search_models`, `loop_publish` |
| **4 Analysis** | Model test suite; loop dominance on subscripted models (CA-05); the quality linter, as the assessor | Exportable causal table and delay marks; policy optimiser (calibration exists, search does not); delay hunting and loop cutting |
| **5 Engine** | 5a, 5b (parallel workers for published batches; the editor keeps one worker between runs), 5c, 5d step 1 (compiled closures, on by default) | **Closed by the owner** (2026-10-31, 2026-11-05): the supplier model is as heavy as models get, so slot-based evaluation, RK2/adaptive stepping and re-baselining are not planned |
| **6 Authoring** | Security carry-overs CR-26/27/28; comments and proposals in place of presence | Molecule library; macros (XMILE macros are expanded on import only); presence and co-editing; offline/PWA; WCAG 2.1 AA audit; a fuller AI model critic (the assessor and its AI narration are the start) |

## Decisions

The October register's recommended defaults have mostly been followed in
practice. Where the owner has said something, it is recorded here.

| # | Decision | Where it stands |
|---|---|---|
| D1 | Market posture | Working position: Loop is **low-code system dynamics for problem solvers**, not a tool for SD coders. Consistent with the recommended (b). |
| D2, D8 | Public sharing, gallery | The published simulator shipped. The gallery and template publishing have not started. |
| D3 | Units | Registry and conversion shipped (#182). Conversion is offered, never applied silently. An equation's units are now checked against the declared units (#469, a warning). |
| D4 | Engine rewrite | Closures shipped (#362). The rest is **not planned** (owner, 2026-11-05): engine performance is treated as closed. |
| D5 | Vensim binary / XMILE write | Read binary: no. Write XMILE: yes, shipped (#368, #403). |
| D6 | Co-editing | Comments and proposals shipped instead (ADR-045/046). Presence not started. |
| D7 | Scripting | Macros only, not started. |
| D9 | Agent-based | Integrate with AB Studio; unchanged. |
| D10, D11 | Order of the phases | Overtaken: the order since October came from use. Kept as history. |
| D12 | Estimates are floors; ship thin, use it, let the next round decide | **The working method.** It is how nearly everything since October was built. |
| New | Open source | Planned. Self-hosting guide shipped (#468). The repo stays on the shared Supabase project (2026-12-17). LICENSE (MIT) added and the full-history secret scan is clean (2026-12-18). Remaining before release: a check of the docs for personal details and local paths. |
| New | MCP distribution | A Claude plugin now, a remote connector later (2026-12-16). The plugin repo exists; the directory listing waits on Anthropic's verified-organisation check. |

## Next

**Still no dates**, and the order is the owner's. What is known:

1. **Open-sourcing**: the clean-up of personal details and local paths (the LICENSE is in).
2. **The two biggest gaps the owner named** (2026-11-05): **data input**
   (build ADR-047: spreadsheet data in evidence records, read by `DATA()`)
   and **the agent platform** (a hosted MCP with OAuth, which is also the
   remote connector route).
3. **Refresh the capability register** from the code. It predates nearly
   everything on this page, which is the gap CA-17 named.
4. **Smaller open items**: CR-26's legacy query-string handoff
   (`LEGACY_QUERY_HANDOFF` in `src/ui/sessionHandoff.js`) is still on until
   Compass sends tokens in the fragment; copying each MCP release into the
   plugin repo is not automated.

Not started and not currently prioritised: the policy optimiser, delay
hunting, the causal table, the gallery, the in-app version diff, molecules,
macros, presence, offline, the WCAG audit, Python export and the HTTP run
API. Each is a row in the October plan, ready to be picked up.
