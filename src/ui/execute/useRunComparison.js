import { useState } from 'react';
import { getRun } from '../../db/models.js';

// The saved-run comparison selection: which sd_runs ids are being overlaid
// as dashed comparison lines, plus a lazy cache of each picked run's full
// fetched row (id -> sd_runs row incl. results/model_snapshot/
// experiment_config).
//
// Extracted from two deliberately-duplicated copies (ExecutePanel's and
// ResultsShell's — ResultsShell's old comment said the copy existed because
// "ExecuteShell and ResultsShell are sibling top-level views ... no shared
// parent to hoist state into"). The shared parent is ModelDetail, which now
// instantiates this ONCE (same precedent as its simulationResult hoist) and
// threads it into both shells — so the Run tab's picker and Run History's
// picker/Compare buttons finally show ONE selection, and that selection
// survives top-level tab switches (both shells are conditionally rendered
// and unmount on switch, which used to silently reset it).
//
// Fetching happens in toggle (on select), not in a useEffect keyed on the
// whole Set, so deselecting one run never triggers a refetch of the others;
// the cache means unselecting and reselecting the same run doesn't refetch
// either.
export function useRunComparison() {
  const [ids, setIds] = useState(new Set());
  const [cache, setCache] = useState(new Map());

  function toggle(runId) {
    setIds(prev => {
      const next = new Set(prev);
      if (next.has(runId)) { next.delete(runId); return next; }
      next.add(runId);
      if (!cache.has(runId)) {
        getRun(runId).then(({ data }) => {
          if (!data) return;
          setCache(c => new Map(c).set(runId, data));
        });
      }
      return next;
    });
  }

  // Removal-only (never fetches): ResultsShell drops a run from the set
  // when it becomes the primary run open in Summary — comparing a run
  // against itself is meaningless. The cached row is deliberately kept, so
  // re-adding it later is instant.
  function evict(runId) {
    setIds(prev => {
      if (!prev.has(runId)) return prev;
      const next = new Set(prev);
      next.delete(runId);
      return next;
    });
  }

  // Patches a cached row's MUTABLE fields (run_label/notes/archived — the
  // only ones sd_runs allows to change after the fact; results/
  // model_snapshot/experiment_config/base_seed are immutable) in place.
  // Regression: HistoryPanel's inline rename persisted a new run_label to
  // the DB and its own local list, but this cache — the one thing the Run
  // tab's overlay/table/CSV-JSON-Markdown export and the chart legend all
  // actually read — was never told, so a renamed comparison run kept
  // showing its old auto-generated "<param diff> — <date> — <seed>" label
  // for the rest of the session. No-op if the run was never selected for
  // comparison (nothing cached to patch).
  function patch(runId, updates) {
    setCache(c => {
      if (!c.has(runId)) return c;
      const next = new Map(c);
      next.set(runId, { ...next.get(runId), ...updates });
      return next;
    });
  }

  return { ids, cache, toggle, evict, patch };
}
