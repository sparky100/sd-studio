# Loop — User Guide

*This guide is written for someone using Loop for the first time: an analyst, student, or team member trying to understand how something changes over time — inventory, population, cash, adoption, whatever it is. It assumes no background in "system dynamics" as a formal discipline. Every screen and button name below is the actual name in the app. Callout boxes marked ⚠️ point out places where the interface uses jargon or behaves in a way that isn't self-explanatory.*

*Last updated: 2026-09-02.*

---

## 1. What Loop actually does

You're modeling something that changes over time and depends on itself — the more inventory you have, the more you can ship, which drains the inventory; the more people already have a disease, the faster it spreads. Loop lets you build a small diagram of the things that build up or drain (**Stocks**), the rates that move between them (**Flows**), and the values that connect them (**Auxiliaries** and **Constants**), then simulate it forward in time and see the result as a chart.

You don't have to build the diagram by hand — the fastest path for a first model is: describe what you're modeling in plain language on the **Describe** tab, let AI draft a first version, review it, then simulate it on the **Run** tab.

## 2. Signing in and starting a model

After signing in, you land on the **Model Library** — a grid of your saved models, a search box, and tag filters. If you have no models yet, you'll see *"Start your first model"* with two buttons: **Use a Template** and **Create a Model**.

Click **Create a Model** (or the **+ New Model** button once you have models). A dialog asks for a **Name** (required) and an optional **Description**, then a **START WITH** section with the options below:

- **Model assistant** (marked *Recommended*, ✨) — describe your model in plain language and let AI draft it. This is the easiest starting point if you've never built one of these before.
- **Draw** (✏️) — start on a blank canvas and build it by hand, node by node.
- **Use a template** (📋) — start from one of the built-in example models (§10 has more on picking one).
- **Import JSON** — upload a `.json` file previously exported from Loop.
- **Import XMILE** — upload a `.xml` / `.xmile` / `.stmx` file from another system-dynamics tool (Vensim, Stella, Insight Maker, …). Loop automatically translates the other tool's equation dialect where it can — `IF...THEN...ELSE`, Vensim's `:AND:`/`:OR:`/`:NOT:` operators, mixed-case function names, and Vensim's two-argument `PULSE` — so a real third-party file, not just one previously exported from Loop, should come in usable. Anything it can't translate imports as-is with a warning rather than being silently dropped or failing the whole import; ⚠️ **check the warning list Loop shows after import** — it names exactly which equations need a manual look (e.g. an assumed pulse height to double-check, or a `WITH LOOKUP` curve that has to be rebuilt by hand, since Loop doesn't yet reconstruct a lookup table from that syntax). Arrays/subscripts, macros, conveyors, and multi-module files still fail loudly with an error rather than silently dropping content.
- **Paste model** — paste model JSON straight from the clipboard.

These import paths are the power-user route, not where a first-time user should start.

Whichever you pick, you land directly inside that tab of your new model.

## 3. The tabs inside a model

Once a model is open, six top-level tabs run across the top:

| Tab | What it's for |
|---|---|
| **Overview** | The model's name, description, and free-form notes (Markdown preview included) — a good place to document what the model is for. **Excel or Loop?** says whether the model's behaviour really comes from feedback or a spreadsheet would do, why, and what would make system dynamics worth using; **Check a run too** adds what happens in a run |
| **Detail** | Build and edit the model — has its own five sub-tabs, see below |
| **Run** | Simulate the model and see results — has its own seven sub-tabs, see below |
| **Run History** | Pick a past run and inspect it — has its own Summary / History sub-tabs, see below |
| **Access & Sharing** | Who else can view or edit this model, plus export (JSON / XMILE) |
| **Versions** | A history of saved versions you can roll back to |

**Detail** has five sub-tabs, switchable at any time — none is "locked in" by which one you picked when creating the model. **Edit** is where you land by default when you open Detail:

| Detail sub-tab | What it's for |
|---|---|
| **Edit** | Every Stock, Flow, Auxiliary, and Constant in one sortable, filterable spreadsheet — filter by name, by kind, or by sub-model (the pill strip above the name box, when the model has sub-models) — click a Formula/Value cell to edit it inline. The toolbar's **Download CSV** / **Copy CSV** / **Import CSV** buttons export the current view or bulk-create/update variables from a spreadsheet |
| **Draw** | The visual canvas — drag shapes from the palette, connect them, see the diagram |
| **Define** | Spreadsheet-style forms — one form per item, precise control over every field |
| **Describe** | Chat with AI to draft or edit the model in plain language |
| **Interview** | A guided, one-question-at-a-time conversation that builds the model as you answer |

**Run** has seven sub-tabs:

| Run sub-tab | What it's for |
|---|---|
| **Run** | Run a single simulation and see the chart |
| **Sensitivity** | Sweep one input (or two, as a grid) across a range and see how the output responds |
| **Scenarios** | Save and compare named sets of input overrides side by side |
| **Model Fit** | Compare your simulation output against empirical data or a sketched reference-mode curve and see fit metrics (RMSE, MAE, MAPE, R²) |
| **Calibrate** | Pick parameters and bounds, then let Loop search for the values that best fit your model's own empirical/reference-mode data (Nelder-Mead) — never applied automatically, review and apply the result yourself |
| **Dominance** | After a run, see which feedback loop actually drove the behavior, and when it took over from another — a different thing from the Draw canvas's **Loops** panel, which only shows loop *structure*, not which one dominates over time |
| **AI Insights** | AI-generated commentary on your simulation results |

**Run History** has two sub-tabs:

| Run History sub-tab | What it's for |
|---|---|
| **Summary** | Choose a saved run and see its metadata, key metrics, chart/table/diagram views, and any goals you've defined |
| **History** | The full list of saved runs — open one to see its summary |

The **History** list supports inline rename (click a run's name to edit it in place), groups entries under a date header once there's more than a handful from the same day, and tags each one with where it came from — a direct run vs. a saved slider preview. The **Summary** view's own "Run details" puts the name, timestamp, and duration front and center; the technical run configuration (method, DT, seed, and the rest) sits below it, demoted, since it matters far less once you're just picking a run out of history.

## 4. Stocks, Flows, Auxiliaries, Constants

These four building blocks are all you need for most models.

**Stock** — a quantity that builds up or drains over time and holds its value in between, like the level of water sitting in a bathtub, the balance in a bank account, or the number of people in a population right now. It only changes when a Flow feeds it or drains it. On the canvas, Stocks are rectangles.

**Flow** — the rate at which a Stock changes, like how fast water pours from a tap into the tub, or how much interest gets paid into an account each period. Flows are the *only* things that change a Stock's value — you can't edit a Stock directly while a simulation runs, only its Flows. On the canvas, Flows are circles connected to the Stock(s) they fill or drain, drawn with a pipe.

**Auxiliary** — a value worked out from other variables, like a percentage, a rate, or a combination of other numbers. It doesn't build up over time; it's recalculated fresh at every moment, purely as a function of whatever it depends on. On the canvas, Auxiliaries are circles with no pipe connections (only thin causal-link arrows, if anything references them).

**Constant** — a fixed number you set once and it stays the same for the whole run, like a price, a percentage, or a starting assumption — unless you go in and change it yourself between runs. On the canvas, Constants are dashed circles.

⚠️ **A worked example.** Model a simple bathtub: a Stock called `Water` (initial value: `50`), a Flow called `Tap` with no source (a "cloud", meaning water comes from outside the model) flowing into `Water`, and a Flow called `Drain` flowing out of `Water` with an equation like `0.1 * Water` (the more water, the faster it drains — this is what makes it a *feedback* system rather than just arithmetic). Run it, and you'll see `Water` rise while the tap wins, then level off as the drain catches up.

## 5. Building on the Draw canvas

On the **Draw** canvas, a **Variables** panel on the left lists every variable, grouped by type, with a search box — drag any row onto the canvas to place it, or click a row to jump to it on the canvas. Below it, the floating **Node Palette** has a **+ Add** button that opens a guided dialog for adding a Stock, Flow, Auxiliary, or Constant, plus direct **Table Function** and **Annotation** buttons. Hover any button to see a one-line description; drag a button onto the canvas to add that shape at that spot. Every node carries a small uppercase type label — **STOCK**, **FLOW**, **AUX**, **CONSTANT**, or **TABLE** — so you can tell the kinds apart at a glance even when names overlap.

**What the canvas shows** is controlled by the **View** menu (top-right of the canvas). It has everything in one place:
- **Diagram:** **Full** is your own arrangement of the whole model; **Stocks & flows** shows just the stock-and-flow backbone on its own tidy layout, which never disturbs the Full one.
- **Show on canvas:** tick Auxiliaries, Constants or Table Functions to draw them in the Full diagram. Stocks and Flows are always shown.
- **Overlays:** the dotted **Causal links** arrows and the **Loop labels** (R/B) markers.
- **Sub-models:** show or hide each sub-model, or **Flatten sub-models** to drop the coloured containers.

None of this changes the model. Each model remembers its View settings, and the **Run** tab's Diagram has its own separate View settings, so changing one never affects the other. Clicking a hidden variable in the Variables panel brings it onto the canvas for you.

Next to it, the **Layout** menu actually moves things (and Undo reverses it). Dragging variables or placing them from Explorer pins their positions. Ghosts have independent pins; moving one never pins its source. **Tidy unpinned** preserves pins and arranges other variables around them. **Reset all** resets shown primary-variable positions and pins; hidden sub-models and ghost pins are preserved. In the Stocks & flows diagram, **Tidy stocks & flows** resets shown stocks/flows and their pins in that diagram only. **Tidy this sub-model** resets just that sub-model's primary positions and pins. Existing pinned overlaps stay in place and are reported under **Model → Health**.

Expanding or collapsing a sub-model makes room by moving overlapping unpinned groups as complete units, preserving their internal arrangement. The selected group stays anchored where possible; distant groups stay put. A group containing pinned members or a pinned ghost stays fixed. Fold state and the resulting positions Undo/Redo together. Unresolved container overlaps appear in **Model → Health**, including cases where shared cross-sub-model docking prevents independent movement.

New models without an established layout arrange sub-models in a compact two-dimensional overview, using their visible collapsed or expanded sizes. Unassigned variables occupy a separate region. Existing saved positions are kept, even if the diagram is tall or overlapping. To opt into a fresh balanced arrangement, show all sub-models in the Full diagram and use **Layout → Reset all**; this deliberately resets primary-variable pins. Partial saved layouts keep their existing coordinates and fill only missing positions.

A **Design / Stocks & Flows** switcher sits at the top-right of the canvas. **Design** is the full canvas with every variable kind; **Stocks & Flows** narrows it to just the Stocks and Flows (Auxiliaries, Constants, and Table Functions are hidden) and auto-tidies their layout — the same view the Run tab's Diagram view shows. Your view choice is remembered per model.

To wire a Flow to a Stock: draw it near the Stock and drag the pipe endpoint onto the Stock's edge, or set **Source**/**Destination** directly in the Inspector panel (click the Flow to open it) or on the **Define** tab's Flow form. A Flow with no source is drawing from an implicit "cloud" (outside the model boundary); same for no destination.

⚠️ **Causal-link arrows appear automatically.** As soon as you reference one variable's name inside another's equation, a thin arrow connecting them appears on the canvas — you don't draw these by hand. If enough of these arrows form a cycle, a floating **Loops** panel appears labeling it **(R)** (Reinforcing — a loop that amplifies change, like compound interest) or **(B)** (Balancing — a loop that resists change and pushes toward equilibrium, like a thermostat). The same panel also lists every individual causal link, each with its +/− polarity and a delete button, so you can find and remove a specific link without hunting for its curve on a busy canvas. You don't need to do anything with this panel for a basic model; it's diagnostic, not something you have to fill in.

⚠️ **Deleting is warn-then-confirm, not blocked.** If you delete a variable that other things still reference, Loop shows a short summary of everything it will clean up automatically (causal links, reference modes, goals, table-function inputs) — and only when an *equation* mentions the deleted variable does it ask you to confirm, because those equations are left behind and flagged as validation errors until you edit them. Deleting a variable nothing else touches is instant, no dialog.

## 6. Writing equations

Every Flow, Auxiliary, and Constant (except the plain-number kind) has an **equation** field — the formula that defines it. Under the equation box are four buttons:

- **Insert Pattern ▾** — a menu of ready-made, plain-language equation shapes (proportional growth/decay, net flow, logistic growth, gap closure, ratio, and more). Pick one and Loop fills in as many of its slots as it can from your model; you assign the rest and insert the finished equation. A fast way to write a common structure without remembering the exact form.
- **Insert Variable ▾** — every other variable in your model, click to insert its name.
- **Insert Function ƒ(x) ▾** — built-in functions grouped by purpose (Math, Delays & Smoothing, Test Inputs, Logic & Comparison, Randomness, Lookup), searchable, each with a plain-language name, an example, and — for the easily-confused delay functions — a note on when to use which one. Click the ▸ next to any function to expand its details before inserting. **Math** covers the standard set: square root, exponential, natural/base-10 log, sine/cosine/tangent, remainder, round, truncate, and two safe-division helpers (`XIDZ`/`ZIDZ`) that return a fallback value instead of stopping the run when the denominator is zero — use one of those instead of a bare `/` whenever the bottom of a fraction could plausibly hit zero.
- **Insert Operator ▾** — comparison and logic operators (`<`, `>=`, `AND`, `OR`, etc.).

Stocks have an **Initial Value** field instead of an equation — the starting value the simulation begins with, which can itself be a formula (as long as it doesn't reference another Stock).

⚠️ **Long formulas get a reading view.** Under the equation box, **How this formula is built** reads the expression as its parts rather than as one line: a sum lists its signed terms, a product its factors (with `÷` marked), an `IF_THEN_ELSE` or a `flag × A + (1 − flag) × B` branch is named as one, and a subexpression that appears twice is badged with the same letter both times — so you can see that the same segment mix is both a multiplier and a divisor, instead of trusting that it is. The line above it says how big the formula is (variables, operators, depth) and marks it **long** past 8 variables or 3 levels; the section opens itself when it is long and stays folded when it is not. **Hover any name in it** to see what that variable is — its kind, units, your description, its value or equation, and its sub-model. Clicking a name selects that variable on the canvas. Nothing is added to your model and the equation is not changed: this is a way to read it, not a rewrite. If a subscripted variable has per-element formulas, the view says how many elements differ but shows the formula the rest share.

⚠️ **Units are optional but recommended.** Leaving units blank produces only a warning, never an error — but filling them in (e.g. `people`, `$/month`) lets Loop catch unit-mismatch mistakes in your equations that would otherwise fail silently.

## 7. Running your first simulation

Open the **Run** tab, then its **Run** sub-tab, and click **▶ Run & Save**. If your model has validation errors (shown at the top of **Define**, e.g. a missing equation), the Run button stays disabled until they're fixed — but *warnings* don't block you.

⚠️ **The single most common "nothing happened" moment: output variables.** Unlike almost everything else in this app, picking which variables to chart is *not* required to run a simulation — and if you skip it, the run completes with no error, but the results area shows "No output variables declared" and nothing to look at. Before your first run, open **⚙ Settings** (in the Run sub-tab) and check the box next to at least one Stock, Flow, or Auxiliary you want to see charted.

If you don't touch **⚙ Settings** at all, Loop still runs using sensible defaults (stop time 100, time step DT 0.25, RK4 integration) — you only need to open it to pick output variables. Settings also lets you change the **Time unit** (unitless, seconds, days, weeks, months, quarters, years), set an optional **Start date** (turns the time axis into a calendar), add a **Warmup** period, fix the random **Seed**, and enable **Stochastic terms**.

Next to **⚙ Settings** is **🎯 Goals**. Goals are pass/fail checks you define against a run — e.g. "stock final value > 1000" or "flow mean < 5" — and the results show a ✓ or ✗ for each against your latest run.

A third toggle, **Reality Checks**, runs Sterman's standard extreme-conditions battery in one click: every selected Constant is forced to 0 and to an extreme, twice the runs each, and Loop reports a pass/fail matrix — a fast sanity check that the model still behaves sensibly at its boundaries, without you having to hand-craft those runs yourself.

After your first run, the **Run** sub-tab also shows **Live Parameter Sliders** for every Constant — drag a slider to re-run the model instantly with that value, which is the fastest way to explore "what if". Each slider shows the Constant's own **Description**, if you've filled one in, so someone reading the model who didn't build it can tell what a parameter actually does. Slider previews are *not* saved to run history automatically; click **💾 Save this preview**, give it a name, and it's kept as both a Run History entry and a Scenario.

## 8. Understanding results

Once a run completes, a **Metrics** section shows a quick-read card per output variable (Peak / Average / Last value), and a view switcher lets you pick how to look at the results — **Per variable** is the default:

- **Per variable** — one small chart per variable, easier to read exact values.
- **Overlay** — every selected output variable on one chart, for comparing shapes/scales.
- **Data** — the raw numbers, one row per time step, with **⬇ Download CSV** / **Download JSON** / **Download Markdown** buttons for getting the data out. CSV is the raw numbers only; JSON and Markdown bundle each included run's model structure (every variable's formula, units, and causal links), parameter values, and settings (seed, DT, stop time, …) together with its results — useful for handing a run's full context to another tool or an LLM, not just its output values.
- **Diagram** — a read-only replay of the whole diagram over time, with a scrubber and an optional per-node sparkline toggle — watch every Stock's level and every Flow's rate animate as the simulated clock advances, with each variable's live value shown next to its name in the Variables panel as you scrub. Selecting Diagram switches into zen mode automatically (hides everything but the canvas and scrubber — the floating button or Escape exits it), and its side panel shows the same **Per variable** small-multiple grid as that view, sized to fill the available space.

⚠️ **Comparing saved runs.** A **Compare saved runs ▾** button (it reads **Comparing N runs ▾** once you've picked any) sits in both the Run tab's toolbar and Run History → Summary — pick up to 3 saved runs and every view above (plus the CSV/JSON/Markdown exports) overlays them as dashed comparison lines or extra columns/entries, each tagged with a short **R1**/**R2**/**R3** badge so a line and its run are easy to match up. On the Run tab only, a pinned **Previous run** row in the same menu overlays the immediately-prior run's result — the fastest way to eyeball "did that last change actually help."

## 9. Sensitivity & Scenarios

**Sensitivity** answers "what if this one number were different?" A row of buttons at the top — **1 Parameter**, **2 Parameters**, **Monte Carlo** — picks which kind of sweep to run; only Constants and Stocks' initial values can be swept (Flows and Auxiliaries are derived from other variables, so they can't be independently set).

- **1 Parameter** — pick one input, a min/max range, and a number of steps (up to 10); Loop runs the model once per step and charts how the output responds across the range. Use this to find out which inputs actually matter.
- **2 Parameters** — pick a second input too (each axis capped at 6 steps, so up to 36 runs) and Loop shows the result as a colour-shaded heatmap — rows and columns are the two parameters' values, cell shading follows the output's final (or min/max) value — alongside the usual overlay chart and table.
- **Monte Carlo** — pick one or more inputs and, for each, a distribution (**Uniform**, with a min/max, or **Normal**, with a mean/standard deviation) instead of a fixed range. Loop draws every listed parameter independently at random, for as many runs as you set (up to 300), and charts the result as a shaded confidence band: the wide band is the 5th–95th percentile, the darker inner band is 25th–75th, and the line is the median. Use this to answer "how uncertain is this output, given how uncertain these inputs really are?" rather than "what's the effect of one specific change" — it's genuine joint uncertainty analysis (every parameter varies on every run together), not a sweep with noise added. Set the **Seed** to reproduce the exact same set of runs later.

⚠️ **A subscripted output needs an Element picked too.** If the variable you choose to chart varies by something (e.g. `Population` by Region), an **Element** dropdown appears next to the output selector — pick the one specific combination (e.g. `East`, or `East, Widget` for a variable that varies by two things at once) you want to sweep or run Monte Carlo against. There's no single number to plot for the variable as a whole, so a choice is required before you can run.

**Scenarios** let you save a named, optionally described set of overrides (e.g. "Aggressive growth": `growth_rate = 0.15`) and compare several side by side against your baseline run, without editing the model itself each time. Like Sensitivity, only Constants and Stocks' initial values can be overridden — never Flows or Auxiliaries. Click the pencil icon on a saved scenario to edit its name, description, or overrides later. **▶ Run & Save Comparison** runs the baseline and every scenario you've checked, shows the full results canvas (Metrics, Parameters, and a **Per variable**/**Overlay**/**Data** view switcher, the same one Results uses) — and saves every variant as a real Run History entry too, each tagged with a **Scenario** badge there, so a comparison you ran here stays reachable later without re-running it. This differs from the **Live Parameter Sliders** on the Run tab (a fast, temporary, one-variant-at-a-time preview that's gone once you navigate away unless explicitly saved — and saving one *creates* a Scenario, so the two aren't really separate mechanisms) and from editing a variable's equation directly on **Define**/**Edit** (a permanent model change, and the only path that can touch Flows/Auxiliaries).

**Calibrate** goes a step further than Model Fit: instead of just scoring how well your current parameters match the empirical data or reference-mode curves you've attached, pick the parameters and a min/max bound for each, and Loop searches (Nelder-Mead) for the values that fit that data best. It never changes your model on its own — review the fit it found and click **Apply** yourself if you want to keep it.

**Dominance** is a post-run view of which feedback loop actually drove the model's behavior, and when — a growth phase might be dominated by one reinforcing loop before a balancing loop takes over as it levels off, for instance. It's a different thing from the **Loops** panel on the Draw canvas: that one shows loop *structure* (which loops exist, R or B) any time, with no run required; Dominance shows which of those loops actually *dominated*, and needs a completed simulation to compute. On a model with subscripts, each element is treated as a variable of its own, so loops are listed per element ("Customers[SME] → Churn[SME]"), and you can see which segment's or region's loop is in charge.

## 10. Describe (AI) and Interview — the easier on-ramps

If you don't know where to start, these two tabs are built to be more forgiving than Draw/Define:

- **Describe** is a chat: tell it what you're modeling in plain language ("hospital bed occupancy, patients arrive, some are discharged each day, capacity is fixed at 200 beds") and it drafts a candidate model — a set of Stocks, Flows, and Constants — for you to review and accept or reject before it touches your actual model.
- **Interview** asks one question at a time and builds the model incrementally from your answers, rather than requiring one big up-front description. Use this if you're not sure how to describe the whole thing at once.

Both are reachable any time from the **Detail** tab, not just at model creation — you can start on **Draw** and switch to **Describe** later if you get stuck, or vice versa.

## 11. Advanced features you can ignore at first

Everything below exists for larger or more rigorous models. None of it is required for a basic model, and several of these panels appear automatically once your model has any data for them — you didn't have to open a menu to trigger them.

- **Table Functions** (also called "lookup curves") — one of the tabs along the top of the **Define** editor. Lets you define a relationship as a hand-drawn curve (a lookup table) instead of a formula. Skip it unless you have a specific non-formulaic relationship to capture.
- **Subscripts** (also called "groups") — one of the tabs along the top of the **Define** editor. Lets one variable stand in for several similar things at once (e.g. one "Region" variable covering North/South/East/West) instead of creating a separate variable for each. Only relevant once you have repeated structure. A variable can vary by more than one thing at a time (e.g. Region **and** Product) — pick each dimension in order on its edit form; order matters, since it's also the order Loop expects when you reference a specific combination as `Var[East, Widget]` elsewhere. A same-shape variable (varying by the exact same dimensions, in the exact same order) can be referenced bare inside another equation and it resolves per-combination automatically; anything else needs the explicit `Var[Element]` / `Var[ElementA, ElementB]` form. ⚠️ **Per-element overrides.** A subscripted Stock, Flow, or Auxiliary's edit form has an optional "Per-element overrides" section — every combination uses the same formula by default, but you can give one specific combination (e.g. just `East, Widget`) its own equation instead, without affecting the rest.
- **Sub-models** — one of the tabs along the top of the **Define** editor (this used to be called "Sectors" — has zero effect on how the model runs, still purely organizational). Groups related variables into a named, colored container you can collapse to a single box on the **Draw** canvas, useful once a diagram has enough variables that you want to tuck away a finished section while working on another. Create one on the **Sub-models** tab, then assign variables to it either from that variable's own edit form or by selecting two or more nodes on the canvas and picking a sub-model from the "Add to sub-model…" toolbar that appears. Click the −/+ toggle in a sub-model's corner (or press Ctrl+Home / Ctrl+End with it selected) to collapse or expand it — collapsing hides its members and reroutes any arrow crossing the boundary to the container itself, so the rest of the diagram still reads correctly, and clicking the container opens the same right-hand editor panel as any other node (rename it, change its color, duplicate the whole group as an independent copy). Collapse state carries over to the **Run** tab's **Diagram** replay too: pick a "headline variable" on the Sub-models tab, and a collapsed container shows that variable's live value and a small trend sparkline while you scrub through results, so a collapsed section still tells you something at a glance. The canvas **View** menu's Sub-models section also has a **Flatten sub-models** checkbox — it temporarily expands every container and hides the colored boxes, rendering members flat on the canvas; unchecking it restores the containers and each one's own collapse state. Purely a view convenience, it never changes the model itself.
- ⚠️ **Analysis** pill (top-right of the canvas) — opens **Evidence & assumptions**, which shows which causal links are backed by cited evidence vs. bare assumptions vs. nothing at all. A rigorous auditing tool for consulting-grade models, not something a first model needs. To actually create or edit an Evidence or Assumption record (rather than just audit coverage), use the **Evidence** / **Assumptions** tabs on the **Define** editor instead — one row per record, with a "Linked to" chip showing everything it backs and a picker for attaching it to another element; the Draw Inspector's own evidence/assumption chips link back to that same Define record with an "Open in Define" icon.
- ⚠️ **Reference Modes** — lets you attach a hand-sketched "this is the pattern I expect to see" curve to a variable, for comparing your simulation's actual behavior against expectations. The **Model Fit** run sub-tab compares your simulation output against these curves (or against empirical data points you've attached to a variable) and reports RMSE, MAE, MAPE, and R².
- **Ghost (shadow) variables** — right-click an auxiliary, constant or table function → "Add ghost here" creates a second visual placement sharing the original's value. An existing ghost also offers "Add ghost", and a causal link offers "Replace with ghost" for an eligible source. Stocks and flows cannot have new ghosts. Layout never creates ghosts. Existing entries, including legacy stock aliases, are preserved; Design → Model → Health reports legacy stock/flow ghosts for review.

## 12. Reports, sharing, and versions

**Exporting and sharing** all lives in the **Access & Sharing** tab:

- **Share model** — a **Private / Public** visibility toggle (anyone with the link can view a public model), and sharing with a collaborator: invite someone by email as a **Viewer** (can see the model and its results) or **Editor** (can also run, save, and create scenarios/versions).
- **Export & publish** — **Export JSON** downloads the model as a JSON file that can be re-imported from the library; **Export XMILE** downloads it in the standard XMILE format for use in other system-dynamics tools.

For raw numbers out of any saved run, open the **Run History** tab → **Summary**, switch to the **Data** view, and click **⬇ Download CSV** — or **Download JSON** / **Download Markdown** if you want that run's parameters and model structure bundled in alongside its results, not just the output values (see §8).

The **Versions** tab keeps a history of saved checkpoints you can review or roll back to — useful before a big structural change.

---

Still stuck? Ask the Help Assistant (the **?** button in the top bar) — it's grounded in this exact guide, so it should be able to point you at the right tab or explain any of the above in more depth.
