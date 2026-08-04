# ADR-018: Empirical Data and Reference-Mode Sketching

**Status:** Accepted  
**Date:** 2026-08-04  
**Follows:** ADR-017 (AI-Led Interview Elicitation and Generic Backing-Link Evidence Model)

## Context

ADR-017 introduced reference modes and evidence/assumption records as text-only annotations. Users could describe a behavior-over-time trend (`trendSketch`) and cite evidence, but they could not:

1. Draw a reference-mode curve.
2. Attach actual empirical observations to evidence records.
3. Compare simulation output against empirical data.

These are standard needs in System Dynamics practice: reference modes are often sketched, and model validation commonly compares simulated trajectories to observed data.

## Decision

### 1. Evidence records can carry inline empirical time-series data

Extend `evidence` records with an optional `dataPoints` array:

```js
{
  id, type, description, source, strength, dateCaptured, lastVerified,
  dataPoints: [{ time: number, value: number }]
}
```

- Data is stored inline in `model_json` (no external file storage in this iteration).
- Only `type: 'data'` evidence records are expected to have `dataPoints`; the validator emits a soft warning if another type carries data.
- Any element type already supported by `backingLinks` (`stock`, `flow`, `variable`, `causal_link`, `reference_mode`, `feedback_loop`) can be backed by an evidence record with data points.

### 2. Reference modes gain a sketch curve and optional empirical link

Extend `referenceModes` with:

```js
{
  id, variableId, description, trendSketch,
  sketchData: [{ time: number, value: number }],
  evidenceId: string | null
}
```

- `sketchData` stores a point-based curve drawn by the user.
- `evidenceId` optionally links the reference mode to an evidence record with empirical data; if `sketchData` is empty, the linked empirical data is used for display and comparison.
- Reference modes remain attached to a variable via `variableId`; the comparison engine evaluates against that variable's simulated trajectory.

### 3. Input methods: point table, CSV import, point-based curve editor

- A shared `DataPointsEditor` component provides a table of time/value rows plus CSV import/export.
- A `ReferenceModeCurveEditor` adapts the existing `TableCurveEditor` SVG drag-to-edit component for time/value curves.
- A shared `csvParse.js` utility handles comma/tab delimiters and optional `time,value` headers.

### 4. Simulation comparison is a first-class results tab

- New engine module `src/engine/compareData.js` computes RMSE, MAE, MAPE, and R² by linearly interpolating the simulation time series to each empirical/reference-mode time point.
- A new "Model Fit" tab in `ExecuteShell` shows summary metrics, a per-variable table, and per-variable observed-vs-simulated mini charts.
- Empirical/reference-mode points are overlaid on the main results chart as `ReferenceDot` annotations.

### 5. Scope and non-goals

- **In scope:** time-based data only; calendar-mode date-based data is not supported in this iteration.
- **In scope:** point-based sketching; freehand pen drawing is not supported in this iteration.
- **Out of scope:** unit conversion or strict unit checking for empirical data; units mismatches are left for future work.
- **Out of scope:** external file storage; large datasets remain inline in `model_json`.

## Consequences

**Good:**
- Users can now validate models against observed behavior, closing a major gap versus professional SD tools.
- Reuses existing ADR-017 backing-link infrastructure, so empirical data automatically works for every backable element type.
- Reuses the existing `TableCurveEditor` SVG component, minimizing new UI surface area.
- Comparison metrics are computed deterministically from the simulation result; no worker changes needed.

**Trade-offs:**
- Inline data storage inflates `model_json` size. For large empirical datasets we may later migrate to Supabase Storage.
- Reference-mode curves are point-based, not true freehand; this matches the existing table-function editor interaction but may feel less natural than a pen tool.
- Empirical overlay uses `ReferenceDot`, so dense datasets will produce many dots rather than a connected empirical line.

## Related files

- `src/engine/compareData.js`
- `src/ui/execute/ModelFitPanel.jsx`
- `src/ui/execute/ExecuteShell.jsx`
- `src/ui/execute/empiricalData.js`
- `src/ui/shared/DataPointsEditor.jsx`
- `src/ui/shared/ReferenceModeCurveEditor.jsx`
- `src/ui/shared/csvParse.js`
- `src/ui/shared/charts/ResultsChart.jsx`
- `src/ui/visual-designer/InspectorPanel.jsx`
- `src/ui/visual-designer/nodes/ReferenceModeBadge.jsx`
- `src/engine/validator.js` (warnings W16–W20)
