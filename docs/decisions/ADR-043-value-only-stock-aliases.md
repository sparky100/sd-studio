# ADR-043: Value-Only Stock Aliases

**Status:** Superseded for creation by Batch 10; legacy rendering retained
**Date:** October 2026
**Amends:** ADR-015 (stock exclusion), ADR-028 (auto-ghost policy)

## Batch 10 amendment — explicit eligible ghosts only

Automatic layout no longer creates ghosts, including cross-sub-model and dense
equation references. New placements are limited to explicit user actions for
auxiliaries, constants and table functions, enforced by `addGhostEntry`.
Stocks and flows cannot acquire new ghosts. Existing entries retain their IDs,
source references, positions and metadata, with no migration. Legacy stock
aliases retain the rendering below; legacy flow entries remain stored without
being rendered, as before. Design → Model → Health reports both for review.

The old `applyAutoGhostPolicy` export is a no-op for the historical baseline
capture script. Its former automatic-placement measurements are historical and
cannot be reproduced by the current policy. No layout or pinning algorithm is
changed by this amendment.

## Context

ADR-015 made only auxiliaries, constants and table functions ghostable. A
ghosted stock would have left a pipe edge to choose between several copies
of the stock, with no principled answer. That left UK Power's largest
crossing family untouched: `network_investment` (Costs) reads three
generation-capacity stocks in Generation (ADR-027, ADR-028 "What this does
NOT fix"). ADR-015 named the way out: ghost the stock's value display
without ghosting its pipe connections.

## Decision

**A ghost of a stock is a value-only alias.**
- `ghostableKind` returns `'stock'` for a stock. Flows stay non-ghostable.
- No schema change: it is an ordinary `graph.ghosts` entry
  (`{id, variableId, x, y}`), and `buildGhostNodes` marks it
  `data.valueOnly`.
- **Pipes never resolve to an alias.** `primaryInstancesOnly` drops ghost
  placements from the instance map, and pipe edges resolve through it in
  both `VisualDesigner.jsx` (`ghostAwareEdges`) and `layoutMetrics.js`.
  Inflows and outflows always attach to the real stock, so ADR-015's
  ambiguity never arises. Collapsed-container rerouting of pipes is
  unchanged.
- Causal links from the stock resolve to the nearest instance, exactly as
  for any other ghost.

**Rendering and interaction.**
- `StockNode` draws an alias dashed, at reduced opacity and with a badge
  ("Value alias — shows this stock's value; its flows stay connected to
  the original stock").
- It shows the stock's value in replay. Its handles are not connectable,
  so no pipe or link can be dragged onto or from it. Users connect to the
  primary.
- The Stocks & flows view, which is about pipes, does not draw aliases.
- The stock's node menu offers "Add value alias here", and the causal-link
  popover's "Replace with ghost" now works for a stock source. Delete,
  drag, select and cascade delete reuse the existing ghost paths.

**Creation: manual plus the existing one-time policy** (Simon's choice,
2026-10-24).
- Stocks join `computeAutoGhostCandidates`, but for the cross-sub-model
  rule only. A stock's home lane already holds its flows and nearby
  readers, so the dense home-lane rule does not apply to stocks.
- The same `autoGhostSeen` gate applies: an alias is suggested once per
  (stock, reading sub-model) on Re-layout or import, and never recreated
  after the user deletes it.
- Nothing runs continuously. The `stockAliases` option (default on) exists
  so `capture-layout-baseline.mjs` can keep Phases 3 and 4 as fixed
  historical points.

## Consequences

**Good** (`layout-baseline.md` Phase 6, the same pipeline as Phase 4):
- UK Power: 72 → 56 edge crossings (−22%) and 26,922 → 20,975px total
  edge length, with 3 stock aliases. There are still 0 overlaps and 0
  tight pairs.
- twelve-sector-city: 103 → 5 crossings, with 16 aliases (one per
  cross-sector read).

**Trade-offs:**
- A model whose sub-models read each other's stocks a lot gets one alias
  per (stock, reading sub-model). On twelve-sector-city that is 16, which
  is more nodes on the canvas.
- An alias cannot be used to draw new connections, so a user who drags
  from it sees nothing happen. They draw from the primary instead.
- Aliases, like every ghost, do not survive an XMILE round trip (ADR-015).
