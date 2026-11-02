# ADR-026: Satellite Constants, Node Pinning, and Re-layout Semantics

**Status:** Accepted
**Date:** August 2026

## Batch 11 amendment — consistent manual pins and fixed obstacles

Manual variable/selection drags and Explorer placement pin the positioned
objects. Ghost drags and Pin/Unpin use the independent `ghost:<entry id>`
identity in `graph.pinnedIds`, never the source variable's ID. Stocks & flows
retain their separate `graph.structurePinnedIds`. No container pins are added.

Tidy unpinned preserves all pins. Tidy this sub-model deliberately clears
primary-member pins only in that sub-model; its tooltip states this. Reset all
clears shown primary-member pins only. Stocks & flows tidy retains its reset
semantics for shown stocks/flows in that diagram; hidden lane pins survive.
Ghost pins and coordinates survive these primary-layout reset operations.

Lane groups with pinned primary members are anchored rather than translated
with the stack. A deterministic node-level repair reserves measured fixed
obstacles (including satellite rows), with 24px clearance, and moves only
colliding unpinned placements. Existing fixed overlaps remain unchanged and are
reported by name in Design → Model → Health. Automatic layout never adds pins
or ghosts. Deleted instances lose their own stale pins.

Batch 12 remains responsible for container collisions and expansion/collapse
reflow. Ghost ownership still follows the source variable's sub-model; a manual
container drag carries those ghosts under the existing rules. Docked constants
remain consumer-owned chips with no independent layout position; this batch
does not change docking. Node avoidance can expand a container and does not
guarantee that sub-model borders or routed edges will be clear.

## Context

Ticket 2 of the "Loop Canvas Layout" series (ADR-025 built the measurement
infrastructure; this is the first ticket to change actual layout
behavior). On the UK Power fixture, 37 of 77 nodes are constants and 33 of
those are referenced by exactly one equation — each a free-floating node
with its own edge, doing no structural work a docked chip couldn't do
instead. Separately, nothing in the canvas could be manually fixed in
place: any auto-layout scrambled a user's own tidying, and there was no
way to protect a hand-placed node from a future re-layout.

## Decision

### Satellite constants: same node/id, different rendering — not a ghost-style duplicate

A constant referenced by exactly one equation renders as a small docked
chip attached to that consumer instead of a free 76px circle with its own
causal-link edge. The classification (`classifySatelliteConstants` in the
new `src/ui/visual-designer/satellites.js`) reuses
`classifyVariableReferences` from `src/engine/variableUsage.js` — its
`breaking` array, which live-scans equation text
(`findIdentifierSpans`), not `model.causalLinks`. That distinction is
load-bearing: `equationCausalLinks.js`'s `syncCausalLinksForEquation` is
confirmed strictly additive (never removes a link when a reference is
edited away), so `causalLinks` can be stale. Because
`classifyVariableReferences` is always live, satellite status recomputes
correctly on every equation edit with no separate cache/invalidation
step — "promote/demote without reload" is a property of the existing
engine function, not new plumbing.

**Same id, not a second node.** ADR-015's ghosts are an EXTRA placement of
a variable alongside its primary. A satellite constant is not that — the
exact same React Flow node (same id, same `model.constants` row, same
`'constant'` React Flow `type`) simply renders through a different branch
of `ConstantNode.jsx` (`data.docked`) at a position computed relative to
its consumer instead of its own `graph.nodes` entry. This was a deliberate
simplification over an earlier ghost-style design (a second node under a
`satellite:` id prefix, mirroring `GHOST_ID_PREFIX`): keeping the same id
means every existing id-based mechanism — `select`/`resolveVariableId`/
`getNodeType`/`onNodeClick`, rename, delete, duplicate, sub-model
container bounding-box math — keeps working completely unchanged. A
satellite is a different RENDERING of a variable, never a second thing to
resolve.

**Docking is a pure render-time transform, never persisted.** Same "derive
from live `nodes`, never write to `model.graph`" rule ADR-024 already
established for sub-model containers' auto-fit bounds
(`refitSubModelContainers`). `applySatelliteDocking` runs inside
`VisualDesigner.jsx`'s `fittedNodes` memo, chained BEFORE
`refitSubModelContainers` so a container's bounding box encloses a docked
member's actual rendered position, not its stale independent one. A
demoted-back-to-full-node constant simply reverts to whatever independent
`graph.nodes` position it already had — nothing to restore, because
nothing was ever overwritten.

**The docked constant's own causal-link edge to its consumer is
suppressed on the canvas** (`edgesWithH`'s filter in `VisualDesigner.jsx`),
unconditionally — even with the 🔗 causal-links toggle on. This is the
actual declutter payoff: the chip's physical proximity to its consumer IS
the connection now. The link itself is untouched in `model.causalLinks` —
render-only suppression, reversible the instant the constant gains a
second consumer.

**Scope-down accepted, not fixed here:** `NODE_SHAPES` (the fallback
sizing table used before a node's first `measured` size arrives) is keyed
by React Flow `type`, which stays `'constant'` for a docked chip — so its
first-paint fallback size is briefly the full 76px circle, not the actual
~100×42px chip, until React Flow measures the real DOM element. This is the
exact same "first paint gap" class of imprecision this codebase already
tolerates everywhere NODE_SHAPES is used as a fallback (documented
repeatedly in `alignmentGuides.js`, `ghosts.js`, `layoutMetrics.js`'s own
comments) — self-corrects after one render, not worth threading
`data.docked` through five independent duplicate-bounding-box helpers to
close a one-frame gap.

### Pinning: `graph.pinnedIds`, dragging is the implicit signal

`model.graph.pinnedIds: string[]` — a new sibling to `graph.ghosts`/
`graph.subModelLayout`, not a field folded into `graph.nodes[id]` (every
existing reader of that map — `computeAutoLayout`'s merge-back,
`alignmentGuides.js`, the whole rebuild path — already treats it as a bare
`{x, y}`; mixing a `pinned` flag in risks something spreading/overwriting
it by accident). `src/ui/visual-designer/pinning.js` is a three-function
pure module (`isPinned`/`pinIds`/`unpinIds`), no schema surprises.

Any manual drag implicitly pins (`onNodeDragStop`) — the ticket's own
"dragging IS the pin signal" instruction, taken literally. The pin write
and the position write land in the SAME `onChange` call, not two: a second
separate `onChange` in one handler would either double up the undo-history
entry, or (worse) spread a stale pre-drag `model`, silently discarding the
position the first call just wrote. This same "one combined patch, not
two onChange calls" discipline applies everywhere else this ADR touches
`pinnedIds` alongside a position write (`handleRelayoutAll` below).

One pin set, not per-view: a stock pinned while dragged in Amounts+Flows
view also holds still for Design view's own Re-layout, and vice versa —
simpler to reason about than tracking pin state per position-map, and
matches the ticket's plain "pinned nodes are never moved by auto-layout"
framing (no mention of per-view pin scope).

A docked satellite constant is never offered the Pin/Unpin menu item — it
has no independent position to freeze (`applySatelliteDocking` overrides
it every render regardless of pin state), so offering Pin there would be a
visible no-op. It becomes pinnable again the moment it's promoted back to
a full node.

### Re-layout semantics: a hard exclude, not a constraint

The existing "Auto-layout" button (`handleAutoLayout`) now excludes pinned
nodes (and satellite constants, and sub-model containers — same exclusion
class) from its dagre input by default; its tooltip is retitled to make
that explicit ("Re-layout unpinned nodes..."). A new "Re-layout all"
command (`handleRelayoutAll`, a third `VariableExplorer.jsx` footer
button) clears every pin AND lays out every node in one combined
`onChange`, behind a `window.confirm` — matching this codebase's own
existing precedent for a reversible-via-Undo destructive action
(`ModelLibrary.jsx`'s model delete, `HistoryPanel.jsx`'s run-record
delete use the same plain `window.confirm`, not a bespoke dialog
component) rather than `ConfirmDeleteDialog`'s heavier data-loss
treatment — clearing pins and relaying out is exactly that same risk
class, and it's a single `Undo` away from fully reverting either way.

**Known, named limitation:** dagre has no concept of a fixed/anchor node.
Excluding a pinned node from the layout input is the only lever
`computeAutoLayout` gives us, and excluding it drops every edge touching
it too (`autoLayout.js`'s own `g.hasNode` guard) — so an UNPINNED node
connected only to pinned neighbors loses that pull entirely rather than
visually "flowing around" them the way a constraint-based or
force-directed layout would. This is the same gap ADR-008 already named
for a different reason: `elkjs` is the documented upgrade path if a later
feature needs constraint-based layout dagre doesn't support — not
addressed here, deliberately, since building real fixed-node constraint
layout is a materially larger effort than what pinning's core promise
("a pinned node never moves") actually requires.

### Metrics: `buildLayoutMetricsInput`'s `satelliteByConstantId` option

`layoutMetrics.js` (ADR-025) gains one optional parameter: a docked
satellite is skipped as a node entirely, not merely resized — it's no
longer an independent point on the canvas for crossing/overlap purposes.
Its edge to its consumer needs no special handling: the existing
`pushEdge` guard already drops any edge touching an unpositioned node,
which an excluded satellite always now is. Omitting the parameter (every
Phase 0 call site, unchanged) reproduces the exact pre-Ticket-2 baseline —
required for `layout-baseline.md`'s Phase 0 section to stay a fixed,
meaningful historical comparison point. `scripts/capture-layout-baseline.mjs`
was generalized to accumulate one `## Phase N` section per ticket
(`upsertSection`, replacing the Ticket-1 script's single-section logic)
and now writes both Phase 0 (unchanged) and Phase 1 (satellite-aware) on
every run.

## Consequences

**Good:**
- UK Power fixture: 77→44 visible nodes (33 constants dock, matching the
  ticket's own "33 satellites, 4 full nodes" acceptance criteria exactly,
  verified as a regression test against the real fixture), edge crossings
  128→58 (a 54.7% drop — comfortably past the ticket's "at least 50%"
  bar, though that specific bar is actually Ticket 3's, not this one's).
  Small fixture (predator-prey) stays at 0 crossings — no regression.
- Zero schema risk to promote/demote: nothing is cached or persisted about
  docking status, so there's nothing to invalidate incorrectly.
- Pin/position writes are provably atomic (one `onChange` per user
  gesture) by construction, not by convention someone has to remember.

**Trade-offs:**
- Pinning is a hard exclude, not a layout constraint — the "flows around
  pinned nodes" visual promise a constraint-based layout would give is
  explicitly NOT delivered here (see "Known, named limitation" above).
- A satellite's first-paint bounding box is briefly the full-node size
  until React Flow measures it — a one-frame imprecision accepted rather
  than fixed, consistent with this codebase's existing tolerance for the
  same class of gap elsewhere.
- Real pointer-drag simulation (`fireEvent.pointerDown/Move/Up`) does not
  reliably trigger `@xyflow/react`'s internal `onNodeDragStop` under
  jsdom — confirmed during this ticket (mocking `getBoundingClientRect`
  didn't unlock it either), the same limitation `VisualDesignerSubModels
  .test.jsx`'s ADR-024 tests already work around by driving the
  Auto-layout button instead of a real drag. The implicit-pin-on-drag
  write is therefore verified by code review + `pinning.test.js`'s
  coverage of `pinIds`, not by an end-to-end drag test.

### Post-merge addition — a per-node visual for pinned state

Pinning shipped with no per-node visual at all — the module comment said
so directly ("no per-node UI reads this map... no separate pinned
visual to keep in sync"). The only way to discover a node was pinned was
to right-click it and read whether the context menu said "Pin" or
"Unpin". A real user report confirmed this was a genuine gap, not a
theoretical one: "what does unpin do, there doesn't seem to be a Pin" —
because dragging any node auto-pins it (`onNodeDragStop`, "dragging IS
the pin signal"), a node can silently end up pinned from an ordinary
drag, with nothing on the canvas hinting that Re-layout will now skip it.

Fixed with `nodes/PinnedBadge.jsx`, a display-only corner badge (bottom-
left — the one corner `ReferenceModeBadge`/the ghost badge/`HiddenDepsBadge`
never use) shown on every pinnable node kind (stock, flow, auxiliary,
constant, table function) when `isPinned(model, node.id)`. Wired into
`VisualDesigner.jsx`'s shared node-`data` builder, keyed by the node's own
id (not `resolveVariableId`'d) — a ghost pins independently of its
primary, matching `onNodeDragStop`'s own key. Explicitly excluded for a
docked satellite chip (`!n.data?.docked`), mirroring the context menu's
own guard, since a docked chip has no independent position to pin in the
first place. No click action — Unpin stays a context-menu action rather
than gaining a second, redundant control surface.


### November 2026: readable docked labels

Docked constants now reserve a 100×42px footprint: the name can wrap across two lines and the compact numeric value occupies its own line. The full name, value and units remain in the tooltip. Docking, sub-model bounds and arrow clearance continue to use the shared satellite dimensions, so the extra label height is included in layout spacing.
