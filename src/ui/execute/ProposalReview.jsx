import { useEffect, useMemo, useState } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import CommentsSection from '../shared/CommentsSection.jsx';
import { useBatchSimulation } from './useBatchSimulation.js';
import { applyOverrides } from '../../engine/applyOverrides.js';
import { evaluateGoalsAcrossRuns } from '../../engine/goalsEvaluation.js';
import { adoptProposal, isStaleProposal, proposalChanges, PROPOSAL_STATUS_LABELS } from '../../engine/proposals.js';
import { decideProposal, MAX_NOTE_LENGTH } from '../../db/proposals.js';
import { formatMetricNumber } from '../shared/charts/formatValue.js';

// The owner's review of one proposal: what it changes, what it does to the
// outputs and the goals (both runs are made here, now, so a stale proposal
// shows today's answer), and the decision. Adopting saves a checkpoint and
// the new values first (onAdopt, in ModelDetail), and records the decision
// after, so a failed save leaves the proposal open. See ADR-046.

const MAX_OUTPUT_ROWS = 12;

function configFor(model) {
  const ed = model.experimentDefaults || {};
  return {
    stopTime: ed.stopTime || 100, dt: ed.dt || 0.25,
    integrationMethod: ed.integrationMethod || 'rk4',
    warmupPeriod: ed.warmupPeriod || 0, seed: ed.seed ?? 42,
    stochasticTerms: !!ed.stochasticTerms,
  };
}

// The outputs worth comparing: the ones the owner chose to output, else the stocks.
function outputRows(model, current, proposed) {
  const byId = new Map([...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || [])].map(v => [v.id, v]));
  const chosen = (model.experimentDefaults?.outputVariables || []).filter(id => byId.has(id));
  const ids = chosen.length ? chosen : (model.stocks || []).map(s => s.id);
  const last = (res, id) => {
    const series = res?.timeSeries?.[id];
    const v = series?.[series.length - 1];
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  };
  return ids.slice(0, MAX_OUTPUT_ROWS).map(id => ({ id, name: byId.get(id).name, from: last(current, id), to: last(proposed, id) }))
    .filter(r => r.from !== null || r.to !== null);
}

export default function ProposalReview({ model, proposal, userId, rowVersion, onAdopt, onCompare, onDecided, onClose }) {
  const { C: d } = useTheme();
  const { run, status, results, error: runError } = useBatchSimulation();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const changes = useMemo(() => proposalChanges(model, proposal.overrides), [model, proposal.overrides]);
  const live = changes.filter(c => !c.missing && c.changed);
  const missing = changes.filter(c => c.missing);
  const stale = isStaleProposal(proposal, rowVersion);
  const open = proposal.proposal_status === 'open';

  useEffect(() => {
    const config = configFor(model);
    run([
      { label: 'Current', modelJson: model, config },
      { label: 'With proposal', modelJson: applyOverrides(model, proposal.overrides || {}).model, config },
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposal.id, proposal.overrides]);

  const scored = useMemo(() => (results ? evaluateGoalsAcrossRuns(model.goals || [], results, model) : null), [results, model]);
  const outputs = useMemo(
    () => (results && results[0]?.result && results[1]?.result ? outputRows(model, results[0].result, results[1].result) : []),
    [results, model],
  );
  const goalRows = useMemo(() => {
    if (!scored || !scored[0] || !scored[1]) return [];
    return (model.goals || []).map((g, i) => ({
      label: g.label || g.id,
      before: scored[0].goalsEval[i], after: scored[1].goalsEval[i],
    })).filter(r => r.before && r.after);
  }, [scored, model.goals]);
  const flipped = goalRows.filter(r => r.before.evaluated && r.after.evaluated && r.before.pass !== r.after.pass);

  const small = { fontSize: t.fontSize.xs, color: d.textMuted, lineHeight: t.lineHeight.loose };
  const btn = { padding: '4px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: busy ? 'default' : 'pointer', fontSize: t.fontSize.xs, color: d.text };
  const cell = { padding: '3px 8px', textAlign: 'right', fontSize: t.fontSize.xs, color: d.text };
  const head = { ...cell, color: d.textMuted, fontWeight: t.fontWeight.semibold, borderBottom: `1px solid ${d.border}` };
  const num = v => (v === null || v === undefined ? '—' : formatMetricNumber(v));
  // A parameter must show as typed: the metric formatter rounds 0.15 to 0.2,
  // which would show a proposal to move 0.15 to 0.2 as "0.2 → 0.2".
  const exact = v => {
    if (v === null || v === undefined) return '—';
    const abs = Math.abs(v);
    return abs !== 0 && (abs >= 1e9 || abs < 1e-6) ? v.toExponential(3) : String(Number(v.toPrecision(8)));
  };
  const delta = (a, b) => {
    if (a === null || b === null) return '';
    if (a === b) return 'no change';
    return a === 0 ? '' : `${b > a ? '+' : ''}${(((b - a) / Math.abs(a)) * 100).toFixed(Math.abs((b - a) / a) < 0.1 ? 1 : 0)}%`;
  };
  const verdict = g => (!g.evaluated ? 'not checked' : g.pass ? 'met' : 'not met');

  async function adopt() {
    setBusy(true);
    setMessage(null);
    const adopted = adoptProposal(model, proposal.overrides);
    const saved = await onAdopt(adopted.model, `Before adopting proposal "${proposal.name}"`);
    if (saved?.error) { setBusy(false); setMessage({ tone: 'danger', text: saved.error }); return; }
    const { error } = await decideProposal(proposal.id, 'adopted', note);
    setBusy(false);
    if (error) {
      setMessage({ tone: 'warning', text: 'The new values are saved in the model, but recording the decision failed. Press Adopt again; it will not change anything a second time.' });
      return;
    }
    onDecided?.();
  }

  async function decline() {
    setBusy(true);
    setMessage(null);
    const { error } = await decideProposal(proposal.id, 'declined', note);
    setBusy(false);
    if (error) { setMessage({ tone: 'danger', text: error.message || 'Could not record the decision.' }); return; }
    onDecided?.();
  }

  return (
    <section aria-label={`Review of proposal ${proposal.name}`} style={{ border: `1px solid ${d.accent}`, borderRadius: t.radius.md, padding: t.space.md, marginBottom: t.space.lg, display: 'flex', flexDirection: 'column', gap: t.space.md }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: t.space.sm, alignItems: 'flex-start' }}>
        <div>
          <div style={{ fontSize: t.fontSize.base, fontWeight: t.fontWeight.bold, color: d.text }}>{proposal.name}</div>
          <div style={small}>{`${PROPOSAL_STATUS_LABELS[proposal.proposal_status] || proposal.proposal_status} · proposed by ${proposal.proposed_by === userId ? 'you' : (proposal.proposed_by_email || 'someone').split('@')[0]}`}</div>
        </div>
        <button type="button" onClick={onClose} style={btn}>Close</button>
      </div>

      {proposal.description && (
        <div>
          <div style={small}>Their reason</div>
          <div style={{ fontSize: t.fontSize.sm, color: d.text, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{proposal.description}</div>
        </div>
      )}
      {stale && <div style={{ ...small, color: d.warning }}>The model has been saved since this was proposed. The “Current” column is today’s value, which may differ from what they saw.</div>}

      <div>
        <div style={small}>What changes</div>
        {live.length === 0 && <div style={small}>Nothing: every proposed value already matches the model.</div>}
        {live.length > 0 && (
          <table data-testid="proposal-changes" style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr><th style={{ ...head, textAlign: 'left' }}>Value</th><th style={head}>Current</th><th style={head}>Proposed</th><th style={head}>Change</th></tr></thead>
            <tbody>
              {live.map(c => (
                <tr key={c.key}>
                  <td style={{ ...cell, textAlign: 'left' }}>{c.name}</td>
                  <td style={cell}>{exact(c.from)}</td><td style={cell}>{exact(c.to)}</td><td style={{ ...cell, color: d.textMuted }}>{delta(c.from, c.to)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {missing.length > 0 && <div style={{ ...small, color: d.warning }}>{`${missing.length} value${missing.length === 1 ? '' : 's'} refer to a variable that no longer exists and will be ignored: ${missing.map(m => m.name).join(', ')}.`}</div>}
      </div>

      <div>
        <div style={small}>What it does to the results</div>
        {status === 'running' && <div style={small}>Running both…</div>}
        {(status === 'error' || runError) && <div role="alert" style={{ ...small, color: d.danger }}>{`Could not run the comparison: ${runError || 'error'}`}</div>}
        {status === 'complete' && (
          <>
            {goalRows.length > 0 && (
              <div data-testid="proposal-goals" style={{ margin: `${t.space.xs} 0` }}>
                <div style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: flipped.length ? d.warning : d.success }}>
                  {flipped.length === 0 ? 'No goal changes its answer.' : `${flipped.length} of ${goalRows.length} goal${goalRows.length === 1 ? '' : 's'} change${flipped.length === 1 ? 's' : ''} its answer.`}
                </div>
                <ul style={{ margin: `${t.space.xs} 0`, paddingLeft: t.space.lg, ...small }}>
                  {goalRows.map((g, i) => <li key={i}>{`${g.label}: ${verdict(g.before)} now, ${verdict(g.after)} with the proposal`}</li>)}
                </ul>
              </div>
            )}
            {goalRows.length === 0 && <div style={small}>This model has no goals, so there is no answer to flip. Compare the outputs below.</div>}
            {outputs.length > 0 && (
              <table data-testid="proposal-outputs" style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead><tr><th style={{ ...head, textAlign: 'left' }}>Final value</th><th style={head}>Current</th><th style={head}>With proposal</th><th style={head}>Change</th></tr></thead>
                <tbody>
                  {outputs.map(o => (
                    <tr key={o.id}><td style={{ ...cell, textAlign: 'left' }}>{o.name}</td><td style={cell}>{num(o.from)}</td><td style={cell}>{num(o.to)}</td><td style={{ ...cell, color: d.textMuted }}>{delta(o.from, o.to)}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
            {onCompare && <button type="button" onClick={onCompare} style={{ ...btn, color: d.accent, marginTop: t.space.xs }}>Show both runs side by side</button>}
          </>
        )}
      </div>

      <CommentsSection anchorType="scenario" anchorId={proposal.id} anchorLabel={proposal.name} defaultOpen />

      {open ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: t.space.xs }}>
          <textarea
            value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={MAX_NOTE_LENGTH}
            placeholder="A note for them (optional)" aria-label="Decision note"
            style={{ width: '100%', boxSizing: 'border-box', padding: t.space.sm, fontSize: t.fontSize.sm, fontFamily: 'inherit', background: d.inputBg, color: d.text, border: `1px solid ${d.border}`, borderRadius: t.radius.sm, resize: 'vertical' }}
          />
          {message && <div role="alert" style={{ ...small, color: d[message.tone] }}>{message.text}</div>}
          <div style={{ display: 'flex', gap: t.space.sm, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" onClick={adopt} disabled={busy || live.length === 0} style={{ ...btn, background: d.accent, color: d.accentText, border: 'none', opacity: busy || live.length === 0 ? 0.5 : 1 }}>
              {`Adopt ${live.length} change${live.length === 1 ? '' : 's'}`}
            </button>
            <button type="button" onClick={decline} disabled={busy} style={btn}>Decline</button>
            <span style={small}>Adopting saves a checkpoint of the model first, then writes these values into it.</span>
          </div>
        </div>
      ) : (
        <div style={small}>
          {`${PROPOSAL_STATUS_LABELS[proposal.proposal_status] || proposal.proposal_status}${proposal.decision_note ? `: ${proposal.decision_note}` : ''}`}
        </div>
      )}
    </section>
  );
}
