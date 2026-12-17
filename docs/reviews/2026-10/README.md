# Loop (SD-Studio) — October 2026 Competitive Review: Assessment & Remediation Plan

Reviewed at commit `c94af63` (2026-10-20). This cycle produced one detailed report plus this synthesis. **No code was changed** — this is a plan for remedial action.

> **Owner: Simon Parkinson** (`@sparky100`, parkinsonsj@gmail.com).
>
> The owner holds this plan, the decision register in §2, and the priority
> order between phases. Every phase below names the same owner, because
> there is one product and one person deciding what it becomes — delegating
> a phase's *execution* is fine, but the *call* on what to build and in what
> order is the owner's, and it is recorded here so that "the plan has no
> owner" can never be said about it again.
>
> What the owner does with this plan, concretely:
> - **Decides** the open decisions in §2 (D1–D12), and can add more.
> - **Sets the order** between phases — the order written here is a
>   recommendation, not a constraint.
> - **Says when a phase is good enough.** Several phases here are
>   "make the thing exist" rather than "make the thing perfect", and the
>   owner decides where that line falls.
> - **Owns the plan's honesty.** If a phase's scope no longer matches what
>   the product needs, the phase changes — not the record of what was
>   decided.
>
> The August 2026 review's decisions (D1–D9 there) were resolved with the
> same owner, and the August plan's open questions were closed the same way.

| Report | Findings | Scope |
|---|---|---|
| [competitive-assessment.md](competitive-assessment.md) | CA-01 … CA-20 · ADV-01 … ADV-12 | Product benchmarked against Vensim, Stella/isee, AnyLogic, Insight Maker, Powersim, Berkeley Madonna, GoldSim, Analytica and the code-first layer (PySD, BPTK-Py, Simulink) |

**Relationship to the August 2026 cycle:** [../2026-08/README.md](../2026-08/README.md) was also a comparative review (its FN series benchmarked against Vensim DSS/PLE, Stella Architect, Powersim, Insight Maker). **Every one of its headline competitive gaps has since shipped** — calibration and optimisation (FN-12), loop-dominance analysis (FN-11), SAVEPER (FN-01), the built-in and distribution library (FN-02), uniflow semantics (FN-04/D7), conservation-safe stocks (FN-05/D8), delay edge-semantics (FN-03/D3), and `.mdl` + arrayed-XMILE import (FN-20). The August verdict — *"a very good builder's tool; not yet an analyst's tool"* — **no longer holds.** This cycle assesses what is left.

---

## 1. Overall assessment

**Verdict: a genuinely competitive system dynamics product that has closed the analyst-tooling gap and now lacks only the trust layer, the deliverable path, external connectivity, and one architectural rewrite — with three advantages the field has no answer to, and a positioning problem that is a choice rather than a defect.**

### Strengths (keep and protect)

- **Three uncontested advantages.** The MCP server (ADV-01) is the only agent-callable surface over an SD engine in existence. The AI elicitation and model-generation surface (ADV-02) is methodology-aware rather than a chat in an IDE. The evidence-and-assumption provenance graph (ADV-03) has no counterpart — Vensim's Reality Check is a structural gate, not a provenance model.
- **One framing nobody else offers.** "Excel or Loop?" (ADV-04) answers a question practitioners ask before they ever open a tool, deterministically, from the equation graph.
- **The technical moat is grounded AI.** Loop's analysis prompts embed already-computed deterministic findings (dominance, fit, drift, polarity, goal outcomes) and instruct the model not to re-derive them (ADV-12). Anyone can prompt a model; Loop can prove what its model did and why, on what evidence. **This is the asset to build the company on.**
- **A real migration wedge.** `.mdl` import (ADV-06) makes Loop one of very few tools that can open a Vensim file.
- **Discipline the field rarely matches.** One parser, no `eval` in model equations, seeded determinism, immutable run records enforced by database triggers (ADV-09) — stronger than any mainstream competitor's default. 38 ADRs, a benchmarked engine, a documented architecture contract, and a real test suite.
- **Mobile parity** (ADV-10) that no desktop incumbent offers, and a collaboration conflict story (ADV-11) better than the one competitor with live sharing.

### Weaknesses (the four clusters)

1. **A performance ceiling — the only architectural gap.** The engine AST-walks on every evaluation (~3,000 steps/s on a large model; the synthetic stress benchmark misses its target by 5–6×). It caps the size of model a practitioner can explore and the scale of sweep or Monte Carlo they can run (CA-01). Everything else in this plan gets cheaper once this lands.
2. **A trust gap — the cheapest credibility available.** Units are checked but never converted and there is no dimensional algebra (CA-03); the report generator exists but nothing in `src/` calls it and there is no PDF, no model documentation, no standalone diagram export (CA-15); "Reproduce Run" is promised in the readiness gate and absent from the code; the capability register is two months stale; `sd_runs.notes`/`archived` are dead columns; the run list is capped at 50 (CA-17). These are the findings a trained modeller finds in an afternoon.
3. **A deliverable gap — the largest commercial gap.** There is no way to publish a working simulator. Vensim DSS publishes to the web with dashboards, Stella publishes through isee Exchange, Insight Maker embeds in a page, Powersim ships end-user tools, AnyLogic has Cloud (CA-14). Loop removed `/shared/run/:id` (ADR-019) and never replaced it. A consultant who builds a model in Loop has nothing to hand a client.
4. **A connectivity gap.** No Excel, no external or live data source, no code-level API, no Python export (CA-11, CA-12). The field's baseline — Vensim, Powersim, AnyLogic and Insight Maker all read spreadsheets — makes Loop a closed world.

### Strategic view

Two of the three field leaders are free (Vensim PLE for education, Insight Maker in full). **Price is table stakes, not differentiation.** Feature parity with Vensim is unwinnable and was the implicit strategy of the August cycle's Phase 3 — correct then, now exhausted. The defensible position is:

> **The only system-dynamics tool where an AI agent can build, validate, run, calibrate, interrogate and defend your model — and the only one that ships its own evidence trail and a publishable result.**

The sequence: **fix the trust layer** (done — restores credibility), **make the model comprehensible** (the product owner's first priority, and the prerequisite for three items already in this plan), **then open the agent platform and publish a simulator** (converts capability into outcomes), **then compile the engine** (the long pole; start it first, ship it last).

### One warning

38 ADRs, a Phase 6 backlog with no dates, `docs/roadmap-ideas.md`, and now a quarter-scale engine project with no home. **The "not done" list is growing as fast as the feature list**, and the perceived gap between what Loop claims and what Loop does is the largest single obstacle to a trained modeller's trust. Consolidate the backlog into a dated, owned, sequenced plan before adding features. The stale capability register is the visible symptom; the cause is that nobody owns the gap list.

**Ownership is now fixed; dates are not.** This plan has an owner (Simon Parkinson — see the note at the top), and every phase names one, so "the plan has no owner" is no longer true of it. What is still missing is **dates**: the phases have effort estimates but no start or end dates, and the backlog in `docs/roadmap-ideas.md` and the August cycle's Phase 5 list is still unordered and undated. The owner's call on the order between phases (D11 below) is what turns the effort estimates into a schedule.

**This plan has already been extended once.** The product owner identified a gap the twenty findings missed — the inability to *understand* a model — and it is now Phase 2. A review that misses something the owner can see has not finished its job, whatever its finding count says.

---

## 2. Decision register (open — for the product owner)

These are the decisions this review deliberately does not make. Each has a recommended default, stated so it can be accepted or overridden in one line.

| # | Decision | Recommended default | Affects |
|---|---|---|---|
| **D1** | **Market posture** — which of the three defensible positions does Loop hold? | **(b) The AI-native, evidence-linked SD studio for practitioners who need a finished, explainable, shareable model.** (a) "Free Vensim alternative" is unwinnable against a free incumbent and a $1,195 professional tier. (c) "Academic SD research tool" requires `.mdl` round-trip fidelity, a model corpus and peer-reviewed adoption — a decade, not a quarter. | Everything below; CA-14, CA-16, ADV-01 |
| **D2** | **Public sharing** — reintroduce a public model route (ADR-019 removed the dead one)? | **Yes, as a deliberate first-class feature**, built on the view-only visitor mode and "Make a copy" that already exist. Not a resurrection of `/shared/run/:id`. | CA-14 |
| **D3** | **Units** — warnings or errors, and is conversion in scope? | **Conversion in scope; flow-vs-stock/time promoted to an error** where both units are declared. Symbolic-only is a permanent discount in the field's eyes. | CA-03 |
| **D4** | **Engine rewrite** — commit to AST→closure compilation? | **Yes.** It is the only finding requiring a rewrite, it caps the product until done, and every analysis feature is cheaper after it. | CA-01, CA-02 |
| **D5** | **Hostile-takeover scope** — does Loop read Vensim `.vdf`/binary, and does it write XMILE back? | **Read: no** (binary format, poor ROI). **Write: yes** — close the export asymmetry so a model imported from Vensim can go back. | CA-13 |
| **D6** | **Co-editing** — presence first, CRDT later? | **Presence + live selection first** (S-M, most of the perceived value); CRDT only if collaboration becomes a growth driver. | CA-10 |
| **D7** | **Scripting** — macros only, or a full scripting layer? | **Macros only.** The goal is user-extensibility without a code editor, not a programming environment. | CA-09 |
| **D8** | **Community** — open public gallery and template publishing? | **Yes**, as part of the publish work (CA-14/CA-16 share most of the machinery). | CA-16 |
| **D9** | **AGM (agent-based) direction** — build hybrid SD/ABM, or integrate with AB Studio? | **Integrate.** Do not rebuild. | §4.3 |
| **D10** | **Comprehension vs the published simulator** — which comes first? | **Comprehension.** It is the product owner's stated first priority; it is a prerequisite for two items already in this plan (the causal tracing in Phase 4, the AI model critic in Phase 6); and most of its value needs no AI at all. The published simulator (CA-14) remains the largest *commercial* gap and should run in parallel if capacity allows, or immediately after. | Phase 2, CA-14 |
| **D11** | **The order between the phases** — the plan proposes one; the owner sets it. | **The proposed order stands until the owner changes it:** Phase 2 slice 3 → Phase 5 (engine compilation) in parallel → Phase 1's published simulator and embed mode → Phase 4's model assertions → Phase 3 (platform) → Phase 6 (authoring). The two rules: a phase that makes another phase cheaper goes first, and anything that needs the engine rewrite waits for it. | §4 |
| **D12** | **How the effort estimates in this plan should be read** — are they forecasts or floors? | **Floors, for anything that creates a new surface.** The published simulator was estimated at one row, "L". It took **five PRs** (#186–#188 and the validation fix inside #186), and every significant defect in it was found by *using* it — the test suite was green throughout while the feature was dead in the hand. The estimate was low because the spec was not knowable in advance: a public surface's behaviour is settled by putting it in front of someone, not by specifying it. So the estimates for the remaining big items — **Phase 5 (engine compilation), Phase 3 (platform), Phase 6 (authoring)** — are read as floors, and the plan's own method for anything that changes the product's shape becomes: **ship a thin version, use it, let the next round decide.** The published cases (Phase 1) are the first item planned this way, and the request for them came out of using the simulator. | §3 Phase 1, §4 |

---

## 3. Consolidated remediation plan

Effort: **S** ≤ 1 day · **M** ≤ 1 week · **L** = multi-weeks. Phase 0 is a prerequisite for verifying everything else. Phase 5 (engine performance) should start immediately and ship last.

**Every phase below is owned by Simon Parkinson** (`@sparky100`) — see the note at the top of this document. The owner sets the order between phases and decides when a phase is done; the sequencing written here is a recommendation.

### Where the work is

*At 2026-10-21. This table is a record; the live status is [docs/PLAN.md](../../PLAN.md).*

| Phase | Status |
|---|---|
| **0 — Restore the trust layer** | **Shipped** (#180, #182) |
| **1 — Publish the deliverable** | **Shipped** (#181, #186) — report, PDF, diagram export, model documentation, published simulator, published cases, the case comparison. **Published cases (Tier 2) next** |
| **2 — Make the model comprehensible** | **Shipped**, all four slices (#183, #184, #185) |
| **3 — Open the platform** | Not started. `loop_explain` and `loop_assert_model` have shipped from other phases |
| **4 — Deepen the analysis** | **The model test suite shipped** (#193). Five rows left: causal tracing, the policy optimiser, subscripted loop dominance, delay hunting, the quality linter |
| **5 — Engine performance** | **5a shipped** (per-model caching: a 6-variant batch of the UK power fixture 94 → 71 ms). **5b (parallel batch workers) next**; the closure compiler follows |
| **6 — Authoring & platform** | Not started. The August cycle's carried-forward security items (CR-26, CR-27, CR-28) were pulled forward and **shipped** |

**In flight:** Phase 5's 5b (5a has shipped). The engine's results must not move, and
that is now enforced rather than hoped for —
`tests/engine/resultsBaseline.test.js` hashes every recorded value of all nine
reference models and the synthetic stress model, and fails if any number
changes.

### Phase 0 — Restore the trust layer (1–2 weeks, mostly small)

**Owner:** Simon Parkinson · **Status: shipped** (PRs #180 and #182)

> PR #180: Reproduce Run, run notes and archiving, run-history paging, cross-model run search, the refreshed capability register, and CI for the app (with the wall-clock assertions moved out of the blocking job). PR #182: the unit registry, dimensions and conversion factors (CA-03), with ADR-038.

| Action | Findings | Effort |
|---|---|---|
| **Units: conversion + dimensional algebra + registry.** Conversion factors for a common unit set; exponent algebra over the AST; flow units derived from stock units ÷ time unit; promote the flow-vs-stock mismatch from warning to error where both units are declared. | CA-03 | M-L |
| **Surface the report and add PDF.** Wire `generateReport()` into the Run/Results UI; add a print-to-PDF action; add a standalone canvas PNG/SVG download; add a per-variable model-documentation generator (closes the August cycle's FN-22). | CA-15, FN-22 | M |
| **Reproduce Run.** The run record already carries snapshot, seed, engine version and config — re-run it verbatim and open the result. | CA-17 | S |
| **Run notes + archive + uncap the run list.** `sd_runs.notes` and `sd_runs.archived` are already columns; add the UI, lift or paginate the 50-run cap, add a cross-model run search. | CA-17 | S-M |
| **Refresh `docs/capability-register.md` from the code.** It is dated August 2026 and predates most of the October cycle. | CA-17 | S |
| **CI for the app.** A push/PR workflow running `npm run test:engine`, `npm run test:ui`, `npm run build`, and the existing MCP check. | CA-18 | S |
| **Accessible run notes / archive / PDF** — fold into the above rather than a separate pass. | CA-20 | S |

### Phase 1 — Publish the deliverable (3–5 weeks)

**Owner:** Simon Parkinson · **Status: shipped** (PR #181, PR #186)

> Shipped: the report, the print-to-PDF path, the standalone diagram export and the
> model-documentation generator (#181). The **published simulator** — a public,
> interactive view of one model at a stable URL, with ADR-039 — shipped in #186, which
> closes CA-14, the largest *commercial* gap in this assessment. The remaining Phase 1
> items — the embed mode beyond the snippet, the version diff and the public gallery —
> are not started.
>
> **The simulator took five PRs, and the plan's one-row estimate was wrong.** #186
> shipped it; #187 fixed pickers that read the model in the wrong place and so came
> up empty; #188 fixed a publish panel that showed nothing until after publishing,
> sliders that promised a button the simulator does not have, and charts that were
> silently dropping the date column. **The test suite was green through all of it** —
> every one of those defects was found by using the thing, and the test fixture had
> been written against a shape the app never passes. See **D12**: the estimates for
> this phase were a floor, and the same is now assumed for the remaining large items.
> The **published cases** below are the first piece of work planned that way — the
> request for them came out of using the simulator.

| Action | Findings | Effort |
|---|---|---|
| **Published simulator.** A stable public URL per published model: live parameter sliders, charts, goal outcomes, a read-only view, and "copy this model". Built on the existing view-only visitor mode, not on the ADR-019 route. | CA-14 | L |
| **Published cases (Tier 1).** Let the owner publish some of the model's **saved scenarios** as named cases, and let a visitor select one. Selecting a case loads its overrides into the sliders and re-runs the model; the visitor can still move a slider from there. **The scenarios are the deliverable and the sliders are the toy** — a client wants the cases you ran for them, with the reasons, not a parameter space to explore. It also surfaces a feature that is currently close to invisible: Loop has scenarios, and the ScenarioPanel is one of the few surfaces nobody knows exists. Built on `sd_scenarios` and `applyOverrides` — no new domain concept. | CA-14, **new** | M |
| **The case comparison (Tier 2).** The published cases side by side: one chart per case, each with its goal status, against the baseline. This is the isee Exchange / AnyLogic Cloud dashboard tier, and where the simulator stops being a page and becomes a deliverable. Depends on Tier 1's payload. | CA-14, **new** | M-L |
| **Embed mode + lightweight dashboard.** Share a model in a page, as Insight Maker and Stella do. *(Partial: the iframe embed snippet shipped with the published simulator, #186; a hosted dashboard is the next tier.)* | CA-14 | M |
| **Model documentation pack.** A per-variable listing enriched with evidence backing, assumptions, units and links — exportable as the audit artefact (extends the August cycle's FN-22 into a deliverable). | CA-15, ADV-03 | M |
| **Version diff.** "What changed between v3 and v7" (closes FN-27). | CA-15 | M |
| **Publish as template + public gallery.** Sharing a model without its data; fork-from-public; model cards. | CA-16, D8 | M |

### Phase 2 — Make the model comprehensible (3–4 weeks)

**Owner:** Simon Parkinson · **Status: all four slices shipped** (PRs #183, #184, #185)

> **Status: all four slices shipped (PRs #183, #184, #185).**
>
> - **Slice 1** — the explanation engine (`src/engine/modelExplanation.js`, pure): `explainVariable`, `explainSubModel`, `explainModel`, `buildExplanationContext`, `buildDerivation`. The derivation tree and the sub-model boundary are the two things no tool in the field offers.
> - **Slice 2** — the Explain panel: a "How this works" section in the Draw canvas's Inspector, and a sub-model section in the Model tab. The tree is a navigation control — clicking a name selects that element on the canvas.
> - **Slice 3** — the **Ask** tab: a question box about the model, grounded in the same engine. The app resolves *which* element the question is about, deterministically, and the AI narrates the engine's findings. The AI never sees the raw model JSON.
> - **Slice 4** — `loop_explain` on the MCP server, so an agent can ask the same question of a model file.
>
> Added 2026-10-20, after the product owner identified a gap this review did not
> find. See "The blind spot" below the table — it changes what this phase is for.

| Action | Findings | Effort |
|---|---|---|
| **The explanation engine** — `src/engine/modelExplanation.js` (pure): `explainVariable`, `explainSubModel`, `explainModel`. **Assembly, not new analysis** — the equation, its resolved symbols, inbound and outbound references (`findVariableReferences`), loops (`detectLoops`), goals, evidence and validator warnings are all things the engine already computes and nothing surfaces. | CA-06, **new** | M |
| **The derivation tree** — a cycle-guarded recursive expansion of an equation, each leaf annotated with its kind, units and value. The "how is this calculated?" answer. The cycle guard is not optional: in SD, `Capacity → Utilisation → Emissions → Capacity` is a *loop*, and naive recursion never terminates. | CA-06, **new** | M |
| **Sub-model boundary detection** — what flows in from outside, what flows out, and the internal accumulation structure. The "how does this sub-model work?" answer, and the one part of it no tool in the field surfaces at all. | CA-06, **new** | M |
| **The Explain panel** — a deterministic panel on any variable, sub-model, node or link. No AI, no tokens, no hallucination risk, instant on a 500-variable model. | CA-06, **new** | M |
| **"Ask about the model"** — the conversational surface, grounded in the explanation engine's bundle. The AI narrates what the app derived; it never infers a mechanism. | CA-06, ADV-12 | M-L |
| **MCP `loop_explain`** — the same bundle, agent-callable. | CA-06, ADV-01 | S |

#### The blind spot

**This review's twenty findings do not include "you cannot understand your own
model", and that is a failure of the review, not of the product.** The
assessment was written by comparing features against competitors — and *no*
competitor solves this either. Vensim shows you an equation and a causal
tracing tree; Insight Maker has "storytelling"; AnyLogic has a model tree.
All of them assume you already speak system dynamics, and none of them
assembles the answer to "how does this work?" for someone who does not.

The product owner asked for it directly: *"allow a user to understand the
model — so they can ask questions: how does this sub-model work, how is
this calculated?"* That is the gap: **a model nobody understands is a model
nobody trusts, maintains, or hands to a colleague.** It is also what turns
the evidence layer (ADV-03) from a structure into a benefit — a backing
link nobody can read in context pays nothing.

The reason it belongs here and not later: it is a **prerequisite for three
items already in this plan** — the causal-tracing work in Phase 4 and the AI
model critic in Phase 6 — and most of its value needs **no AI at all**.

### Phase 3 — Open the platform (3–5 weeks, parallelisable with Phase 1)

**Owner:** Simon Parkinson · **Status: not started** (one row partially advanced by Phase 2)

| Action | Findings | Effort |
|---|---|---|
| **Extend MCP with the missing verbs:** `loop_trace_causes` (now built on the Phase 2 explanation engine), `loop_generate_document`, `loop_export_python`, `loop_search_models`, `loop_assert_model`, `loop_diff_versions`, `loop_publish`. *(Partial: `loop_explain` shipped in Phase 2; `loop_assert_model` shipped in Phase 4.)* | CA-06, CA-07, CA-12, ADV-01 | M |
| **Hosted MCP with OAuth**, so an agent can work on models in the cloud rather than only local files. | ADV-01 | L |
| **HTTP run API** — POST a model, get results — reusing the MCP's `format: "json"` result shapes. | CA-12 | M |
| **Excel in/out** (`.xlsx`) and a data-source connector (CSV URL / REST). | CA-11 | M-L |
| **Python export** (PySD-compatible where possible). | CA-12 | M |
| **Close the XMILE export asymmetry** — 2-D arrays, per-element overrides, `exceptEquations`. | CA-13 | S-M |

### Phase 4 — Deepen the analysis (2–3 sprints)

**Owner:** Simon Parkinson · **Status: the model test suite shipped; the rest not started**

> The **model test suite** shipped: a model's own stored expected values, checked
> against every run, with a green/red report in the Run tab (a new **Tests** tab)
> and on the MCP (`loop_assert_model`). A goal says what must be true; a test says
> what the model *did*, so a change that moves its behaviour is visible rather
> than discovered later — the same idea as a unit test, applied to a simulation.
> **No competitor has this**: Vensim's Reality Check is a structural gate, not a
> record of what the model produced. The goal assertions (a goal whose metric is
> 'always' or 'never') are reported alongside, so the author's intent and the
> recorded facts sit in one place.

| Action | Findings | Effort |
|---|---|---|
| **Model assertions and a model test suite.** Extend `goals` with an assertion kind that fails the run; stored expected-behaviour fixtures per model; a green/red report in the Run tab and on MCP. **No competitor has this — it is a moat, not parity.** *(Shipped: the stored fixtures, the Run-tab report and `loop_assert_model`. The goal assertion kind already existed — the 'always'/'never' metrics — and is now reported with the tests.)* | CA-07 | M |
| **Causal tracing, analysis side** — the exportable causal table, delay marks on links, and inferred polarity folded in. (The recursive causes/uses tree itself is Phase 2's derivation tree, and is not repeated here.) | CA-06 | M |
| **Policy/scenario optimiser** — an objective over goal outcomes, searched across constant ranges using the existing sweep machinery. | CA-04 | M-L |
| **Loop dominance for subscripted models** — per-element scoring aggregated to dimension groups. | CA-05 | M |
| **Delay hunting and "cut the loop" analysis** — Sterman's delay-hunting method, and the loop-cutting test the approach analysis still does not perform. | ADV-04, ADV-05 | M-L |
| **Model-quality linter surface** — the August cycle's FN-18 scorecard, on top of the 23 warnings that now exist. | CA-03, CA-08 | S-M |

### Phase 5 — Engine performance (the long pole)

**Owner:** Simon Parkinson · **Status: 5a shipped; 5b next**

> **The plan's original row was aimed at the wrong bottleneck, and measuring it
> changed the order.** Profiling the *published* UK energy model (rather than
> the synthetic stress benchmark) showed where a real model's time actually
> goes:
>
> | | % of wall | |
> |---|---|---|
> | `buildScope` | 18.4% | the per-sub-step scope build |
> | `evalNode` | 16.4% | **the tree-walking evaluator — the compiler's target** |
> | `validateModel` | 11.3% | per run; depends only on the *model* |
> | `detectLoops` + `dfs` | 8.0% | inside the validator — per run, model-only |
> | `topologicalSort` | 5.1% | per run, model-only |
>
> Two consequences. **The compiler's target is ~19% of the runtime, not the
> 10–50× this plan's synthetic benchmark promises** — that figure is real, but
> the benchmark was built to be evaluator-dominated, and closing the evaluator
> entirely on a real model is 1.26×. And **~24% of the runtime is per-run work
> that depends only on the model**, recomputed identically for every variant of
> a five-case comparison or a 49-point sweep.
>
> The order below follows the measurement, not the original estimate. The
> **guarantee** is unchanged and now enforced: the engine's results must not
> move — `tests/engine/resultsBaseline.test.js` hashes every recorded value of
> all nine reference models and the stress model, and fails if any number
> changes.

| Action | Findings | Effort |
|---|---|---|
| **5a. Cache the model-only work per model** — validation, loop detection and the topological sort depend on the model's *structure*, not on the run, so a five-case comparison or a 49-point sweep should not redo them per variant. ~24% of the runtime, and **no numerical risk at all**. | CA-01 | S-M |
| **5b. Run a batch's variants in parallel workers.** Five variants on five cores is the difference between a 5.4-second wait and a 1.3-second one. A fraction of the compiler's work and risk, and it scales with the core count. | CA-01 | M |
| **5c. `buildScope` — the per-sub-step scope build** (18.4%). Fold it into the compiled form: closures reading a flat array rather than a rebuilt object. | CA-01 | M |
| **5d. Compile the AST to closures.** One compilation per model, reused across all its runs. **Closures, not generated source** — the deployed site's CSP is `script-src 'self'` with no `'unsafe-eval'`, and it is enforced (an injected inline script is blocked), so `new Function` and `eval` cannot run in the page or the worker. Worth ~19% of the runtime on a real model, and the 10–50× on the synthetic benchmark. | CA-01 | L |
| **Integration-method breadth** — RK2 and an optional adaptive step controller; surface the delay order reduction as a run property rather than a string warning. | CA-02 | M |
| **Then re-baseline** the performance envelope, the MCP step caps (currently 200,000 / 2,000,000) and the sweep/Monte-Carlo limits against the new headroom. | CA-01 | S |

### Phase 6 — Authoring & platform (ongoing backlog)

**Owner:** Simon Parkinson · **Status: not started**

| Action | Findings | Effort |
|---|---|---|
| **Molecule / structure library** — aging chain, supply line with WIP, workforce-with-training, price-setting, capacity acquisition. Closes FN-17. | CA-08 | M |
| **Macros / user-defined functions** (D7). | CA-09 | M-L |
| **Presence + live selection**, then CRDT if warranted (D6). | CA-10 | S-M / L |
| **Offline / PWA**, then evaluate an on-prem story (the MCP server already runs fully locally — it is the seed). | CA-19 | M / L |
| **WCAG 2.1 AA audit**, remediation, and a published accessibility statement (Vensim states Section 508 compliance — a public-sector procurement bar). | CA-20 | M |
| **AI model critic** — a structured critique of a model against the standard SD modelling process and the validation battery, not just a generator. Built on the Phase 2 explanation engine: the deterministic critique already exists (23 warnings, the extreme-conditions battery, leverage tiers, archetypes, the approach analysis) and has no surface. | ADV-02, ADV-12 | M-L |

---

## 4. Suggested immediate next step

**Phases 0, 1 and 2 are shipped** (#180–#197). What remains, in order:

1. **Phase 5's 5a and 5b** — the two measured items, in that order:
   per-model caching of the model-only work (~24% of the runtime, no
   numerical risk), and a batch's variants run in parallel workers (a
   5.4-second wait becomes a 1.3-second one). **The engine's results must
   not move**, and that is enforced by
   `tests/engine/resultsBaseline.test.js` — every recorded value of all
   nine reference models and the stress model, hashed, failing the build
   if any number changes.
2. **Phase 5's 5c and 5d** — the per-sub-step scope build, and then the
   closure compiler. The compiler is worth ~19% of the runtime on a real
   model (not the 10–50× the synthetic benchmark promises) and must be
   *closures*: the site's CSP forbids `eval` and `new Function`.
3. **Phase 4's remaining five rows** — causal tracing, the policy
   optimiser, subscripted loop dominance, delay hunting, the quality
   linter. The model test suite itself has shipped.
4. **Phase 1's published cases, Tier 2** — the cases side by side, each
   with its goal status, against the baseline. *(Tier 1 shipped in
   #190; the comparison shipped in #192 — so this row is done and is
   listed here only for completeness.)*
5. **Phase 3 (the platform) and Phase 6 (authoring)** are untouched. The
   August cycle's carried-forward security items (CR-26 auth token in a
   URL, CR-27 a conditional `Bearer` header, CR-28 unfenced prompt
   content) were pulled forward from Phase 6 and have shipped. CR-26
   still reads the legacy query-string handoff until Compass sends the
   tokens in the fragment; then `LEGACY_QUERY_HANDOFF` is switched off.

**Still no dates.** The plan names an owner per phase but no schedule, and
that remains the plan's own open gap — it needs the owner's call, not
more analysis.

---

## 5. What this review does not cover

Pricing strategy for Loop; unit economics; marketing and positioning execution; the sibling applications (Flow, Lens, Compass) and cross-app strategy; the legal position of the XMILE standard or Vensim's `.mdl` format; execution of the accessibility audit.

Competitive claims are a snapshot dated 2026-10-20 and were not verified by installing any competitor. Pricing in particular comes from a single published comparison whose authors work for a competing vendor — **re-verify before quoting any of it externally.** The AI comparison row ages in months; AnyLogic in particular is moving quickly.
