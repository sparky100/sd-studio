# ADR-050: Choosing Which Loops Get Canvas Labels

**Status:** Accepted
**Date:** December 2026
**Extends:** ADR-031 (UX-05 opt-in R/B loop labels), ADR-040 (loop ranking)

## Context

Loop labels (the R/B chips on the canvas) were either off or on, and when on
the canvas decided which loops to label by itself: the five loops that matter
most once a run had ranked them, otherwise up to twenty named mechanisms. The
Run diagram never ranked, so it only ever showed named loops.

On a model with many named mechanisms and a ranked run (the Heat Pump
Demonstrator, for example) the modeller wants to choose: just the mechanisms
they named, just the few loops that drive the behaviour, or both. Too many
labels crowd the diagram; too few hide the story being told.

## Decision

Add a **Label** choice under View → Overlays → Loop labels, shown while loop
labels are on:

| Choice | Labels |
|---|---|
| Suggested (`auto`, default) | Unchanged behaviour: the top 5 loops that matter once ranked, otherwise named loops (at most 20). |
| Named loops only (`named`) | Loops named in `model.loopNames`, ranking or not. |
| Top loops only (`top`) | The top N loops that matter in the latest run. Nothing without a ranking. |
| Named + top loops (`namedTop`) | The named loops plus the top N. |
| All loops (`all`) | Every detected loop, plus named loops the search did not reach. |

N is set alongside (1 to 20, default 5).

- **Persistence.** `loopLabelMode` and `loopLabelTopN` are saved in the
  existing per-model, per-surface view-prefs bundle (`sd.viewPrefs.<id>` and
  `sd.runViewPrefs.<id>`), healed on read. Unlike the on/off switch, which
  Design still always opens with off, Design remembers the choice: it only
  ever reduces clutter. Nothing is written to the model.
- **No invented importance.** The top-loop choices never fall back to short
  structural paths. Without a usable ranking (no run, still scoring, or too
  complex for the quick analysis) they label nothing beyond named loops, and
  the View menu says why.
- **Run diagram.** A read-only canvas with a simulation result now ranks
  that result, but only while its labels are on and set to a top-loop
  choice, so the ordinary Run diagram does no extra scoring. Embedded
  read-only canvases with no result (AI Designer preview, Dominance's
  one-loop view) are unchanged.
- **Pure selection.** The choice is applied by `selectLabelledLoops` in
  `loopLabelOverlay.js`, unit-tested without rendering the canvas.

## Consequences

- A modeller presenting a model can show only the mechanisms they named, or
  only the loops that drive the run, on both Design and Run.
- "All loops" can still crowd a large model; it is there for small models
  and for checking, and its tooltip says so.
