# The plan — where the work is

**One page to find everything.** Nothing here is a second copy of the plan;
it is a pointer and a snapshot, so it cannot drift from the documents it
points at.

| Document | What it is |
|---|---|
| **[reviews/2026-10/README.md](reviews/2026-10/README.md)** | **The plan.** The assessment's synthesis, the decision register (D1–D12), and the six remediation phases. Read this one. |
| [reviews/2026-10/competitive-assessment.md](reviews/2026-10/competitive-assessment.md) | The assessment behind it — CA-01…CA-20, ADV-01…ADV-12, and the 37-row feature matrix against the field. |
| [capability-register.md](capability-register.md) | What Loop can actually do, written from the code. The visible symptom of a gap nobody owned. |
| [../AGENTS.md](../AGENTS.md) | The sprint log — what shipped, what was decided, and why. |
| [decisions/](decisions/) | The ADR register. |
| [reviews/2026-08/README.md](reviews/2026-08/README.md) | The August 2026 review — **superseded**; every headline gap in it has since shipped. |

## Where the work is

*Snapshot at 2026-10-21. The plan itself is the live version.*

| Phase | What it is | Status |
|---|---|---|
| **0** | The trust layer — the capability register, CI, run provenance | Shipped (#180, #182) |
| **1** | The deliverable — report, PDF, diagram export, model documentation, **published simulator**, **published cases**, **the case comparison** | Shipped (#181, #186, #190, #192). Left: the embed mode beyond the snippet, the version diff, the public gallery |
| **2** | Make the model comprehensible — the explanation engine, the Explain panel, the Ask tab, `loop_explain` | Shipped, all four slices (#183–#185) |
| **3** | Open the platform — the remaining MCP verbs, the hosted MCP, the HTTP run API, Excel in/out, Python export | Not started (`loop_explain` and `loop_assert_model` have come from other phases) |
| **4** | Deepen the analysis — **the model test suite shipped** (#193); causal tracing, the policy optimiser, the quality linter | Partly shipped |
| **5** | Engine performance. **In progress: 5a (per-model caching) and 5b (parallel batch workers)**, in that order. Then the per-sub-step scope build, then the closure compiler | In progress |
| **6** | Authoring & platform — molecules, macros, co-editing, offline, the WCAG audit, the AI model critic, and the August backlog carried forward | Not started |

**In flight:** Phase 5's 5a and 5b, and nothing else. The engine's results
must not move, and that is now enforced rather than hoped for —
`tests/engine/resultsBaseline.test.js` hashes every recorded value of all
nine reference models and the synthetic stress model, and fails the build if
any number changes.

**Still no dates.** Every phase has an owner and an effort estimate but no
schedule. That is the plan's own open gap, and it is the owner's call.

## How the plan is executed now

**Read D12 in the plan's decision register.** The short version:

The published simulator was estimated at one row, "L". It took **five PRs**
(#186–#188 and the validation fix inside #186), and **every significant
defect was found by using it** — the test suite was green throughout while
the feature was dead in the hand, because the fixture had been written
against a shape the app never passes.

So: **the effort estimates in the plan are floors for anything that creates
a new surface, not forecasts.** A public surface's behaviour is settled by
putting it in front of someone, not by specifying it. The method for
anything that changes the product's shape is now: **ship a thin version,
use it, and let the next round decide.**

Phase 5 shows the same lesson from the other end. The plan's headline item
— compiling the AST to closures — targets the tree-walking evaluator, which
is **~19% of the runtime on a real published model**, not the 10–50× the
synthetic stress benchmark promises. Profiling found bigger, cheaper wins:
**~24% of the runtime is per-run work that depends only on the model**, and
a batch's variants can run **in parallel workers**. The order changed; the
measurement is in the plan.

## Next up

**Phase 5's 5a and 5b**, then 5c and 5d.

Then Phase 4's remaining rows (causal tracing, the policy optimiser,
subscripted loop dominance, delay hunting, the quality linter), then
Phase 3 (the platform) and Phase 6 (authoring) — including the three
small security items carried over from August: CR-27 sends
`Bearer undefined` when there's no token, CR-26 puts an auth token in a
URL, and CR-28 leaves user content unfenced in the LLM prompts.
