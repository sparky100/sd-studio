# ADR-047: Spreadsheet and External Data Input — Data Lives in Evidence Records

**Status:** Proposed. Built (December 2026): slice 3 (`.xlsx` upload with a sheet picker), the dated-CSV part of slice 2, and slice 1, `DATA(series[, fallback])` with `seriesName`, `between`, `unit`, the `import` / `asOf` / `expectedUpdate` provenance, coverage and due-update warnings, and the series list in a run's `meta.dataSeries`. Not built: aggregation on import, Model Health UI for the warnings beyond the validator list, arrayed `DATA`, URL refresh, MCP file import, XMILE/MDL mapping.
**Date:** October 2026
**Implements:** CA-11 (closed world: no Excel, no external data source), first slices

## Context

Loop models that are meant to be evidence-based keep their real-world
numbers in two places today, and neither is right:

- **Hard-coded constants and table functions.** The UK electricity supplier
  model carries the October 2026 cap's wholesale allowance as a constant
  (`c_oct_2026_cap_wholesale`) and the forward curve as a table function
  (`base_forward_curve`). When Ofgem publishes the January cap, someone edits
  numbers by hand, and nothing in the model says the old ones were stale.
- **Evidence records with `dataPoints`.** These already carry a source and a
  `dateCaptured`, and Fit to data, Calibrate and the chart overlays read them.
  But they are **comparison only**: no equation can read them, so the same
  numbers are typed twice, once as evidence and once as a constant.

The modeller's actual data lives in a spreadsheet. The question Simon asked
was the right one: *where would a spreadsheet sit?*

What already exists and should be reused rather than duplicated:

| Piece | Where | What it gives us |
|---|---|---|
| Evidence records with `dataPoints`, `source`, `dateCaptured` | model JSON | A home for data that carries provenance |
| `backingLinks` (evidence → variable) | model JSON | The link from a record to the variable it informs |
| CSV / tab-separated paste import | `src/ui/shared/csvParse.js`, `DataPointsEditor.jsx` | Paste from Excel already works (tab-delimited) |
| Calendar time | `src/engine/calendarTime.js` | One conversion between dates and model time |
| `LOOKUP(table, x)` | `src/engine/equations.js` | The pattern for a function whose first argument names a non-variable thing, excluded from compute dependencies |
| Run records with an immutable `model_snapshot` | `sd_runs`, `reproduce.js` | Every run already freezes the model it ran |
| Flow's `dataSources` / `paramSource` / `scheduleFeed` | sparky100/Des-Studio | A worked shape for URL sources, and lessons (below) |

Lessons from Flow's live data, which Loop should not repeat:

1. Flow fetches from the **browser**, with an auth header held in the model.
   That hits CORS on most public data sites and puts secrets in model JSON,
   which a published simulator would serve to anyone (ADR-039 warns of this).
2. When a fetch fails, Flow logs a warning and **silently runs the static
   model**. A run whose inputs quietly changed is the worst outcome for an
   evidence-based model.
3. Flow fetches **at every run**, so two runs a minute apart can differ for a
   reason nobody can see afterwards.

## Decision

### 1. The spreadsheet sits in an evidence record, as data, not as a file

A spreadsheet is **imported**, not linked: its values are copied into one or
more evidence records of type `data`, and the record carries where they came
from. The file itself is not stored. One record holds **one series**; a sheet
with five columns makes five records that share an import id, so every
existing reader (Fit to data, Calibrate, chart overlays, backing links,
validator) keeps working unchanged on each one.

New optional fields on an evidence record (all additive; old models load as
they are):

```jsonc
{
  "id": "ev_cap_unit_rate",
  "name": "Ofgem cap: electricity unit rate, direct debit",
  "type": "data",
  "source": "Ofgem, Energy price cap, https://www.ofgem.gov.uk/energy-price-cap",
  "dateCaptured": "2026-10-31",          // existing: when we took the data

  "seriesName": "cap_unit_rate",         // NEW: identifier equations use
  "unit": "p/kWh",                       // NEW: checked by the unit registry (ADR-038)
  "dataPoints": [                        // existing; points may now carry a date
    { "date": "2025-10-01", "value": 26.35 },
    { "date": "2026-01-01", "value": 27.69 }
  ],
  "between": "step",                     // NEW: "linear" (default) | "step"
  "asOf": "2026-10-01",                  // NEW: date of the newest observation
  "expectedUpdate": "quarterly",         // NEW: "daily" | "monthly" | "quarterly" | "yearly" | null
  "import": {                            // NEW: how to repeat the import
    "id": "imp_2026_10_31_a",            // shared by records from one sheet
    "from": "paste",                     // "paste" | "csv" | "xlsx" | "url" | "mcp-file"
    "fileName": "cap_history.xlsx",      // as given; never a full local path
    "sheet": "Unit rates", "column": "Direct debit",
    "rows": 12, "importedAt": "2026-10-31T12:04:00Z",
    "digest": "sha256:…"                 // of the parsed points, for "has it changed?"
  }
}
```

The numbers are the evidence, so they live **only** in the evidence record.
Model notes are not touched by import or refresh (Simon's standing rule:
evidence never goes in model notes). The model documentation already lists
evidence records, so a data source shows up there with its provenance for
free.

### 2. Equations read a series with `DATA(series)`

```
cap_unit_rate_now = DATA(cap_unit_rate)
wholesale_price   = DATA(forward_price, modelled_wholesale_price)
```

- The first argument names a record's `seriesName`, the way `LOOKUP`'s first
  argument names a table. It is resolved from a new `scope.__dataSeries`, and
  like `LOOKUP` it is **excluded from compute dependencies**: a series is
  exogenous, so it adds no causal link and no feedback loop, and loop
  dominance and full loop analysis see it as a boundary input.
- The series is read **at the current model time**. Dates convert to model
  time through `calendarTime.js`, the same code the chart axis and `DATE` use,
  so the chart's date label and the value an equation sees cannot drift. A
  record whose points carry dates needs calendar mode (a start date and a time
  unit); the validator says so as an error, in the same words as E12.
- Between points, `between` decides: `linear` (the `LOOKUP` interpolation) or
  `step` (hold each value until the next, which is right for a quarterly price
  cap).
- **Outside the data**, the optional second argument is the model's own
  formula: use the data where there is data, and the model where there isn't.
  This is the system dynamics point of the feature: history drives the model
  up to today, then the feedback structure takes over. With no second
  argument the last value is held, and the run reports it (section 4).
- When a variable uses `DATA(x)`, Loop adds the backing link from that record
  to the variable if it is missing, so evidence coverage counts it.
- One series per call in this ADR. Arrayed variables read per-element series
  later (section 7, step 4).

`DATA` is chosen over Vensim's `GET XLS DATA('file.xlsx', 'sheet', 'A', 'B2')`
on purpose: a formula should name *what* it reads, not *where in a workbook*
it was. The workbook location is provenance and sits in `import`.

### 3. Runs freeze the data they used — for free

Because the values live in the model JSON, every run's `model_snapshot`
already contains the exact series it read. Reproduce Run
(`reproduce.js`) works unchanged, and a run from before a refresh still
reproduces bit for bit. Each run summary also lists, per series, its `asOf`
and `import.digest`, so "which data was this run on?" has a one-line answer
without opening the snapshot.

**Nothing fetches during a run, ever.** A published simulator (ADR-039) runs
the data the author last saved; a visitor never triggers a fetch, and the page
shows each series' source and "data to <asOf>".

### 4. Loop says when data is stale or does not cover the run

New warnings, advisory and never blocking, in Model Health and the run
summary:

| Warning | When |
|---|---|
| **Data is due an update** | `asOf` plus `expectedUpdate` is before today. "Ofgem cap unit rate: data to 1 Oct 2026, updated quarterly, next due by 1 Jan 2027." |
| **Data ends before the run does** | The run goes past the last point and `DATA` has no second argument. Says how long the last value was held. |
| **Data starts after the run does** | The run starts before the first point. |
| **Large series** | Over 5,000 points. Suggests aggregating at import; the model JSON travels in links, MCP files and published pages. |
| **Unit mismatch** | The record's `unit` and the variable's unit disagree (ADR-038 rules). |

### 5. Getting data in, in order of build

1. **Paste or CSV, with dates.** Copy cells from Excel and paste (tab-separated
   already parses), or upload a CSV. Two fixes to today's parser are needed:
   date columns (`2026-10-01` currently parses as the number 2026) and
   multi-column sheets (pick the date column, then one or more value columns,
   each becoming a record). An optional "aggregate to month / quarter / year
   (mean, sum, last)" step for half-hourly data.
2. **`.xlsx` upload in the browser.** Same mapping screen, with a sheet picker.
   The parser is loaded only when someone opens an `.xlsx`, so it costs
   nothing on the main bundle.
3. **Refresh from a URL, through a server proxy.** A record may carry
   `import.url`: a published Google Sheet's CSV link, a OneDrive/SharePoint
   share link, or a public source (Ofgem, Elexon BMRS / Insights API, ONS,
   National Grid ESO data portal). A Supabase edge function `fetch-data`
   fetches it, with a host allowlist, a size limit and no stored secrets in
   model JSON; the browser never fetches the third-party URL itself. A refresh
   is something the author **does** ("Refresh data", and an offer to refresh
   when a model opens with stale data), not something a run does. It shows
   what changed (new points, revised values, digest) before it saves. If the
   fetch fails, the old data stays and the author is told; nothing falls back
   silently.
4. **The local MCP server reads files on disk.** `loop_import_data` reads a
   CSV or `.xlsx` path into records, storing the file name and modified time
   (not the full path); `loop_refresh_data` re-reads it and reports what
   changed. This is how an assistant keeps a model current from a workbook
   Simon maintains locally, and it fits the MCP's "everything runs on your
   computer" rule.

## Why refresh-then-run, not fetch-at-run-start

The obvious alternative is Flow's: fetch every source when a run starts. It
was rejected because:

- **Reproducibility.** Two runs a minute apart could differ for an invisible
  reason. With refresh-then-run, data only changes when someone chose to
  change it, and the change is a recorded edit.
- **Published simulators stay stable.** A client's page cannot change under
  them because a data site moved a column, and a page cannot fail because a
  data site is down.
- **Failures are visible.** A fetch is a separate act with its own result,
  so a failed fetch cannot become a silently different run.
- **Batch work stays fast.** Monte Carlo, sensitivity and calibration run a
  model hundreds of times; none of them should touch the network.

The cost is that data is only as current as the last refresh. The staleness
warning (section 4) is what makes that cost visible.

## Consequences

- Equations can finally read evidence, so a number is entered once, with its
  source, and shows up in the formula, the backing links, Fit to data and the
  documentation.
- Model JSON grows with data. The 5,000-point warning and import-time
  aggregation keep that in check; models that need very long high-frequency
  series are out of scope.
- `DATA` is a new function, so XMILE and MDL export need a mapping. XMILE has
  no direct equivalent; export writes the series as a graphical function of
  `TIME` and notes it in the export summary. MDL import of `GET XLS DATA` /
  `:DATA:` variables can map to an evidence record with `import.from: "xlsx"`
  but no values, flagged as "needs data".
- The edge function in step 3 is new server surface. It needs the allowlist,
  a response size cap, a timeout and per-user rate limiting from day one.

## Not in this ADR

- Live or streaming data, and data during a run.
- Writing results back to Excel (CA-11's other half); CSV export exists.
- Databases, authenticated APIs and stored credentials.
- Swapping data sets by scenario (for example "low / high forward curve"). A
  natural follow-up: a scenario overrides which record a `seriesName` resolves
  to.

## Build order

| # | Slice | Size | Depends on |
|---|---|---|---|
| 1 | `DATA(series[, fallback])` in the engine: `seriesName`, `between`, date points via `calendarTime`, dependency exclusion, validator errors, auto backing link, run summary lists series used | M | — |
| 2 | Import screen: paste / CSV with date columns, multi-column to several records, optional aggregation; staleness and coverage warnings in Model Health | M | 1 |
| 3 | `.xlsx` upload (lazy-loaded parser, sheet picker) | S | 2 |
| 4 | Arrayed `DATA`: one column per subscript element | S–M | 1, 2 |
| 5 | Refresh from URL via `fetch-data` edge function, with change preview | M | 2 |
| 6 | MCP `loop_import_data` / `loop_refresh_data` for CSV and `.xlsx` on disk | S–M | 1 (2 for shared mapping code) |
| 7 | XMILE/MDL mapping for `DATA` | S | 1 |

Slice 1 is the one that changes what a model can say; slices 2 and 3 are what
make it daily-usable for someone who works in Excel. The first real use should
be the supplier model's Ofgem cap and forward curve, replacing
`c_oct_2026_cap_wholesale` and `base_forward_curve`, so the design is tested
on data that actually goes stale every quarter.
