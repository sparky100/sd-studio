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
| **1** | The deliverable — report, PDF, diagram export, model documentation, **published simulator** | Shipped (#181, #186). **Next: published cases** (below), then the embed mode beyond the snippet, the version diff, the public gallery |
| **2** | Make the model comprehensible — the explanation engine, the Explain panel, the Ask tab, `loop_explain` | Shipped, all four slices (#183–#185) |
| **3** | Open the platform — the remaining MCP verbs, the hosted MCP, the HTTP run API, Excel in/out, Python export | Not started |
| **4** | Deepen the analysis — **model assertions** (the moat), causal tracing, the policy optimiser, the quality linter | Not started |
| **5** | Engine compilation — AST to closures. The long pole: a quarter, and the only item needing a rewrite | Not started |
| **6** | Authoring & platform — molecules, macros, co-editing, offline, the WCAG audit, the AI model critic, and the August backlog carried forward | Not started |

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
use it, and let the next round decide.** The published cases are the first
item planned that way — the request for them came out of using the
simulator.

## Next up

**The published cases.** Let the owner publish some of the model's saved
scenarios as named cases, and let a visitor select one. The scenarios are
the deliverable and the sliders are the toy: a client wants the cases you
ran for them, with the reasons, not a parameter space to explore.

Then **the case comparison** — the published cases side by side, each with
its goal status, against the baseline. That is the isee Exchange / AnyLogic
Cloud dashboard tier, and where the simulator stops being a page and
becomes a deliverable.
