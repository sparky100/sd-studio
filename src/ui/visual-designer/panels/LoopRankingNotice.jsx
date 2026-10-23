import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { useLoopRankingInfo, shareWords } from '../loopRankingContext.js';
import { loopAnalysisLimitWords } from '../../../engine/loopDominance.js';

// One line saying where the loop ranking comes from — the latest run, an
// older run, or no run yet — with a Run button when a run would help.
// Renders nothing outside the Design canvas (no ranking context).
export default function LoopRankingNotice() {
  const { C: d } = useTheme();
  const info = useLoopRankingInfo();
  if (!info) return null;
  const { status, stale, unsupported, tooComplex, onRun, running } = info;

  let text;
  let action = null;
  if (tooComplex) text = loopAnalysisLimitWords(tooComplex).replace(' The loops are still listed in Design.', '');
  else if (running) text = 'Running the model…';
  else if (unsupported) text = 'Which loops matter can’t be worked out for models with subscripts yet.';
  else if (status === 'none') { text = onRun ? 'Run the model to see which loops matter.' : 'Fix the model’s errors, then run it to see which loops matter.'; action = 'Run'; }
  else if (status === 'working') text = 'Working out which loops matter…';
  else if (status === 'error') { text = 'Couldn’t work out which loops matter from the last run.'; action = 'Run again'; }
  else if (stale) { text = 'Ranked from a run before your last edit.'; action = 'Run again'; }
  else text = 'Ranked by the latest run: the loops that matter first.';

  return (
    <div data-testid="loop-ranking-notice" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', fontSize: t.fontSize.xs, color: d.textMuted, margin: '0 0 6px' }}>
      <span style={{ flex: '1 1 160px' }}>{text}</span>
      {action && onRun && !running && (
        <button
          type="button" onClick={onRun}
          style={{ fontSize: t.fontSize.xs, border: `1px solid ${d.accent}`, background: 'none', color: d.accent, borderRadius: t.radius.sm, padding: '2px 8px', cursor: 'pointer' }}
        >{action}</button>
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
