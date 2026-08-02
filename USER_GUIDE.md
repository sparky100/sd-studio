# SD Studio — User Guide

*This guide is written for someone using SD Studio for the first time: an analyst, student, or team member trying to understand how something changes over time — inventory, population, cash, adoption, whatever it is. It assumes no background in "system dynamics" as a formal discipline. Every screen and button name below is the actual name in the app. Callout boxes marked ⚠️ point out places where the interface uses jargon or behaves in a way that isn't self-explanatory.*

*Last updated: 2026-07-31 (first pass).*

---

## 1. What SD Studio actually does

You're modeling something that changes over time and depends on itself — the more inventory you have, the more you can ship, which drains the inventory; the more people already have a disease, the faster it spreads. SD Studio lets you build a small diagram of the things that build up or drain (**Amounts**), the rates that move between them (**Flows**), and the calculations that connect them (**Calculations** and **Constants**), then simulate it forward in time and see the result as a chart.

You don't have to build the diagram by hand — the fastest path for a first model is: describe what you're modeling in plain language on the **Describe** tab, let AI draft a first version, review it, then simulate it on the **Run** tab.

## 2. Signing in and starting a model

After signing in, you land on the **Model Library** — a grid of your saved models, a search box, and tag filters. If you have no models yet, you'll see *"Start your first model"* with two buttons: **Use a Template** and **Create a Model**.

Click **Create a Model** (or the **+ New Model** button once you have models). A dialog asks for a **Name** (required) and an optional **Description**, then a **START WITH** section with four ways to begin:

- **Model assistant** (marked *Recommended*, ✨) — describe your model in plain language and let AI draft it. This is the easiest starting point if you've never built one of these before.
- **Draw** (✏️) — start on a blank canvas and build it by hand, node by node.
- **Use a template** (📋) — start from one of the built-in example models (§10 has more on picking one).
- **Import a file** or **paste JSON** (under *OR IMPORT*) — bring in an existing model, either a `.json` file exported from SD Studio or a pasted XMILE/JSON model from elsewhere. This is a power-user path, not where a first-time user should start.

Whichever you pick, you land directly inside that tab of your new model.

## 3. The tabs inside a model

Once a model is open, five top-level tabs run across the top:

| Tab | What it's for |
|---|---|
| **Design** | Build and edit the model — has its own four sub-tabs, see below |
| **Run** | Simulate the model and see results — has its own four sub-tabs, see below |
| **Results** | Your history of past simulation runs |
| **Access** | Who else can view or edit this model |
| **Versions** | A history of saved versions you can roll back to |

**Design** has five sub-tabs, switchable at any time — none is "locked in" by which one you picked when creating the model. **Table** is where you land by default when you open Design:

| Design sub-tab | What it's for |
|---|---|
| **Table** | Every Amount, Flow, Calculation, and Constant in one sortable, filterable spreadsheet — click a Formula/Value cell to edit it inline |
| **Draw** | The visual canvas — drag shapes from the palette, connect them, see the diagram |
| **Define** | Spreadsheet-style forms — one form per item, precise control over every field |
| **Describe** | Chat with AI to draft or edit the model in plain language |
| **Interview** | A guided, one-question-at-a-time conversation that builds the model as you answer |

**Run** has four sub-tabs:

| Run sub-tab | What it's for |
|---|---|
| **Run** | Run a single simulation and see the chart |
| **Sensitivity** | Sweep one input (or two, as a grid) across a range and see how the output responds |
| **Scenarios** | Save and compare named sets of input overrides side by side |
| **AI Insights** | AI-generated commentary on your simulation results |

## 4. Amounts, Flows, Calculations, Constants

These four building blocks are all you need for most models.

**Amount** — a quantity that builds up or drains over time and holds its value in between, like the level of water sitting in a bathtub, the balance in a bank account, or the number of people in a population right now. It only changes when a Flow feeds it or drains it. On the canvas, Amounts are rectangles.

**Flow** — the rate at which an Amount changes, like how fast water pours from a tap into the tub, or how much interest gets paid into an account each period. Flows are the *only* things that change an Amount's value — you can't edit an Amount directly while a simulation runs, only its Flows. On the canvas, Flows are circles connected to the Amount(s) they fill or drain, drawn with a pipe.

**Calculation** — a value worked out from other variables, like a percentage, a rate, or a combination of other numbers. It doesn't build up over time; it's recalculated fresh at every moment, purely as a function of whatever it depends on. On the canvas, Calculations are circles with no pipe connections (only thin causal-link arrows, if anything references them).

**Constant** — a fixed number you set once and it stays the same for the whole run, like a price, a percentage, or a starting assumption — unless you go in and change it yourself between runs. On the canvas, Constants are dashed circles.

⚠️ **A worked example.** Model a simple bathtub: an Amount called `Water` (initial value: `50`), a Flow called `Tap` with no source (a "cloud", meaning water comes from outside the model) flowing into `Water`, and a Flow called `Drain` flowing out of `Water` with an equation like `0.1 * Water` (the more water, the faster it drains — this is what makes it a *feedback* system rather than just arithmetic). Run it, and you'll see `Water` rise while the tap wins, then level off as the drain catches up.

## 5. Building on the Draw canvas

The floating **Node Palette** on the left has one button per building block, plus **Table Function** and **Annotation**. Hover a button to see a one-line description; click or drag it onto the canvas to add that shape.

To wire a Flow to an Amount: draw it near the Amount and drag the pipe endpoint onto the Amount's edge, or set **Source**/**Destination** directly in the Inspector panel (click the Flow to open it) or on the **Define** tab's Flow form. A Flow with no source is drawing from an implicit "cloud" (outside the model boundary); same for no destination.

⚠️ **Causal-link arrows appear automatically.** As soon as you reference one variable's name inside another's equation, a thin arrow connecting them appears on the canvas — you don't draw these by hand. If enough of these arrows form a cycle, a floating **Loops** panel appears labeling it **(R)** (Reinforcing — a loop that amplifies change, like compound interest) or **(B)** (Balancing — a loop that resists change and pushes toward equilibrium, like a thermostat). You don't need to do anything with this panel for a basic model; it's diagnostic, not something you have to fill in.

## 6. Writing equations

Every Flow, Calculation, and Constant (except the plain-number kind) has an **equation** field — the formula that defines it. Under the equation box are three buttons:

- **Insert Variable ▾** — every other variable in your model, click to insert its name.
- **Insert Function ƒ(x) ▾** — built-in functions grouped by purpose (Delays & Smoothing, Test Inputs, Logic & Comparison, Randomness, Lookup), searchable, each with a plain-language name, an example, and — for the easily-confused delay functions — a note on when to use which one. Click the ▸ next to any function to expand its details before inserting.
- **Insert Operator ▾** — comparison and logic operators (`<`, `>=`, `AND`, `OR`, etc.).

Amounts have an **Initial Value** field instead of an equation — the starting value the simulation begins with, which can itself be a formula (as long as it doesn't reference another Amount).

⚠️ **Units are optional but recommended.** Leaving units blank produces only a warning, never an error — but filling them in (e.g. `people`, `$/month`) lets SD Studio catch unit-mismatch mistakes in your equations that would otherwise fail silently.

## 7. Running your first simulation

Open the **Run** tab, then its **Run** sub-tab, and click **▶ Run & Save**. If your model has validation errors (shown at the top of **Define**, e.g. a missing equation), the Run button stays disabled until they're fixed — but *warnings* don't block you.

⚠️ **The single most common "nothing happened" moment: output variables.** Unlike almost everything else in this app, picking which variables to chart is *not* required to run a simulation — and if you skip it, the run completes with no error, but the results area shows "No output variables declared" and nothing to look at. Before your first run, open **⚙ Settings** (in the Run sub-tab) and check the box next to at least one Amount, Flow, or Calculation you want to see charted.

If you don't touch **⚙ Settings** at all, SD Studio still runs using sensible defaults (100 time steps, RK4 integration) — you only need to open it to pick output variables.

## 8. Understanding results

Once a run completes, a view switcher lets you pick how to look at it:

- **Overlay** — every selected output variable on one chart, for comparing shapes/scales.
- **Per variable** — one small chart per variable, easier to read exact values.
- **Table** — the raw numbers, one row per time step.
- **Flow** — a read-only replay of the whole diagram over time, with a scrubber — watch every Amount's level and every Flow's rate animate as the simulated clock advances. (Despite the name, this replays the *entire* diagram, not just Flow variables.)

## 9. Sensitivity & Scenarios

**Sensitivity** answers "what if this one number were different?" — pick a Constant or an Amount's initial value, a range to sweep it across, and an output to watch; SD Studio runs the model repeatedly across that range and charts how the output responds. Use this to find out which inputs actually matter.

Tick **"Sweep a second parameter"** to vary two inputs at once. SD Studio runs every combination (each axis capped at 6 steps, so up to 36 runs) and shows the result as a colour-shaded heatmap — rows and columns are the two parameters' values, and cell shading follows the output's final (or min/max) value — alongside the usual overlay chart and table.

**Scenarios** let you save a named set of overrides (e.g. "Aggressive growth": `growth_rate = 0.15`) and compare several side by side against your baseline run, without editing the model itself each time.

Both only offer Constants and Amounts to override — Flows and Calculations are derived from other variables, so they can't be independently set.

## 10. Describe (AI) and Interview — the easier on-ramps

If you don't know where to start, these two tabs are built to be more forgiving than Draw/Define:

- **Describe** is a chat: tell it what you're modeling in plain language ("hospital bed occupancy, patients arrive, some are discharged each day, capacity is fixed at 200 beds") and it drafts a candidate model — a set of Amounts, Flows, and Constants — for you to review and accept or reject before it touches your actual model.
- **Interview** asks one question at a time and builds the model incrementally from your answers, rather than requiring one big up-front description. Use this if you're not sure how to describe the whole thing at once.

Both are reachable any time from the **Design** tab, not just at model creation — you can start on **Draw** and switch to **Describe** later if you get stuck, or vice versa.

## 11. Advanced features you can ignore at first

Everything below exists for larger or more rigorous models. None of it is required for a basic model, and several of these panels appear automatically once your model has any data for them — you didn't have to open a menu to trigger them.

- **Table Functions** — a permanent tab on Define. Lets you define a relationship as a hand-drawn curve (a lookup table) instead of a formula. Skip it unless you have a specific non-formulaic relationship to capture.
- **Subscripts** — a permanent tab on Define. Lets one variable stand in for several similar things at once (e.g. one "Region" variable covering North/South/East/West) instead of creating a separate variable for each. Only relevant once you have repeated structure.
- **Sectors** — a permanent tab on Define. Purely a color-coding tool to group related variables visually on a large diagram; has zero effect on how the model runs.
- ⚠️ **Evidence / Assumption coverage** — a floating canvas panel showing which causal links are backed by cited evidence vs. bare assumptions vs. nothing at all. This is a rigor/auditing tool for consulting-grade models, not something a first model needs.
- ⚠️ **Leverage Points** — a floating panel that audits your model against Donella Meadows' "places to intervene in a system" framework (numbers/parameters, delays, feedback loop strength, information flows, goals). Advanced, optional.
- ⚠️ **Reference Modes** — lets you attach a hand-sketched "this is the pattern I expect to see" curve to a variable, for comparing your simulation's actual behavior against expectations. Optional.
- ⚠️ **Ghost (shadow) variables** — right-click the canvas → "Add ghost" creates a second visual copy of an existing variable elsewhere on the diagram (useful for reducing crossing arrows on a large model). A ghost shares its value with the original; it isn't a separate variable.

## 12. Reports, sharing, and versions

The **Run** tab can generate a downloadable HTML report summarizing your model structure, the run configuration, results, and (if AI is configured) narrative recommendations — useful for sharing outside the app.

The **Access** tab controls who else can view or edit a model (owner/editor/viewer roles) via the **Share** button. The **Versions** tab keeps a history of saved versions you can review or roll back to — useful before a big structural change.

---

Still stuck? Ask the Help Assistant (the **?** button in the top bar) — it's grounded in this exact guide, so it should be able to point you at the right tab or explain any of the above in more depth.
