import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { useLoopRankingInfo, shareWords } from '../loopRankingContext.js';

// One line saying where the loop ranking comes from — the latest run, an
// older run, or no run yet — with a Run button when a run would help.
// Renders nothing outside the Design canvas (no ranking context).
export default function LoopRankingNotice() {
  const { C: d } = useTheme();
  const info = useLoopRankingInfo();
  if (!info) return null;
  const { status, stale, unsupported, tooComplex, onRun, running, method, onOpenDominance } = info;

  let text;
  let action = null;
  let secondary = null;
  if (tooComplex) {
    // The quick analysis can't rank this model. Offer the analysis that can,
    // in place, rather than sending the reader to another tab to press the
    // button the notice names.
    text = onRun
      ? 'The quick loop analysis can’t rank this model’s loops. A full loop analysis can.'
      : 'Use Run → Dominance → Run full loop analysis to identify influential loops. The structural search is limited or cannot score enough paths.';
    action = onRun ? 'Run full loop analysis' : (onOpenDominance ? 'Open Dominance' : null);
    if (onRun && onOpenDominance) secondary = { label: 'Open Dominance', handler: onOpenDominance };
  } else if (running) text = 'Running the model…';
  else if (unsupported) text = 'Loop importance could not be calculated for this run.';
  else if (status === 'none') { text = onRun ? 'Run the model to see which loops matter.' : 'Fix the model’s errors, then run it to see which loops matter.'; action = 'Run'; }
  else if (status === 'working') text = 'Working out which loops matter…';
  else if (status === 'error') { text = 'Couldn’t work out which loops matter from the last run.'; action = 'Run again'; }
  else if (stale) { text = 'Ranked from a run before your last edit.'; action = 'Run again'; }
  else text = method === 'full' ? 'Ranked by full loop analysis of the latest run.' : 'Ranked by the latest run: the loops that matter first.';
  const handler = action === 'Open Dominance' ? onOpenDominance : onRun;

  return (
    <div data-testid="loop-ranking-notice" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', fontSize: t.fontSize.xs, color: d.textMuted, margin: '0 0 6px' }}>
      <span style={{ flex: '1 1 160px' }}>{text}</span>
      {action && handler && !running && (
        <button
          type="button" onClick={handler}
          style={{ fontSize: t.fontSize.xs, border: `1px solid ${d.accent}`, background: 'none', color: d.accent, borderRadius: t.radius.sm, padding: '2px 8px', cursor: 'pointer' }}
        >{action}</button>
      )}
      {secondary && !running && (
        <button
          type="button" onClick={secondary.handler}
          style={{ fontSize: t.fontSize.xs, border: 'none', background: 'none', color: d.accent, padding: 0, cursor: 'pointer' }}
        >{secondary.label}</button>
      )}
    </div>
  );
}

// "In the latest run: in charge 51% of the run" for one loop, or nothing
// when there is no ranking. `withNotice` adds the where-it-came-from line.
export function LoopShareLine({ stableId, withNotice = false }) {
  const { C: d } = useTheme();
  const info = useLoopRankingInfo();
  if (!info) return null;
  const entry = info.status === 'ready' ? info.byStableId.get(stableId) : null;
  return (
    <>
      {entry && (
        <div data-testid="loop-share" style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
          {`${info.stale ? 'In a run before your last edit' : 'In the latest run'}: ${shareWords(entry)}`}
        </div>
      )}
      {withNotice && !entry && <LoopRankingNotice />}
    </>
  );
}
