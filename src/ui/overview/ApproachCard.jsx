import { useEffect, useMemo, useRef, useState } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { analyseApproach } from '../../engine/approachAnalysis.js';
import { useSimulation } from '../execute/useSimulation.js';
import { runConfigFor } from '../execute/FitToDataPanel.jsx';

// Overview → "Excel or Loop?": does this model need system dynamics, or
// would a spreadsheet do? The verdict from structure shows straight away;
// "Check a run too" runs the model here and adds its behaviour (loop
// dominance changing hands, stocks on loops turning). See approachAnalysis.js.

const MARK = { loop: '●', excel: '○', neutral: '·' };

export default function ApproachCard({ model }) {
  const { C: d } = useTheme();
  const sim = useSimulation();
  const [open, setOpen] = useState(false);
  // The run belongs to the model it was made from; an edit drops it.
  const [checked, setChecked] = useState(null); // { model, analysis }
  const ranFor = useRef(null);

  const structural = useMemo(() => analyseApproach(model), [model]);

  useEffect(() => {
    if (sim.status !== 'complete' || !sim.result || !ranFor.current) return;
    setChecked({ model: ranFor.current, analysis: analyseApproach(ranFor.current, sim.result) });
  }, [sim.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const analysis = checked?.model === model ? checked.analysis : structural;
  const running = sim.status === 'running';

  function checkRun() {
    ranFor.current = model;
    sim.run(JSON.parse(JSON.stringify(model)), runConfigFor(model));
    setOpen(true);
  }

  const color = analysis.verdict === 'loop' ? d.success : analysis.verdict === 'either' ? d.warning : d.accent;
  const small = { fontSize: t.fontSize.xs, color: d.textMuted };
  const linkButton = { border: 'none', background: 'none', padding: 0, color: d.accent, cursor: 'pointer', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold };

  return (
    <section data-testid="approach-card" aria-label="Excel or Loop?" style={{ padding: t.space.md, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderLeft: `4px solid ${color}`, borderRadius: t.radius.md }}>
      <div style={{ ...small, fontWeight: t.fontWeight.bold, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: t.space.xs }}>Excel or Loop?</div>
      <div data-testid="approach-verdict" style={{ fontSize: t.fontSize.base, fontWeight: t.fontWeight.bold, color: d.text }}>{analysis.headline}</div>
      <div style={{ fontSize: t.fontSize.sm, color: d.text, marginTop: t.space.xs, lineHeight: t.lineHeight.loose }}>{analysis.summary}</div>
      <div style={{ ...small, marginTop: t.space.xs }}>
        {analysis.fromRun ? 'From the model’s structure and a run.' : 'From the model’s structure.'}
        {sim.status === 'error' && <span style={{ color: d.danger }}> The run failed: {sim.error}</span>}
      </div>

      <div style={{ display: 'flex', gap: t.space.md, marginTop: t.space.sm, flexWrap: 'wrap' }}>
        <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)} style={linkButton}>{open ? 'Hide why' : 'Why?'}</button>
        {!analysis.fromRun && (
          <button type="button" onClick={checkRun} disabled={running} style={{ ...linkButton, opacity: running ? 0.6 : 1 }}>
            {running ? 'Running…' : 'Check a run too'}
          </button>
        )}
      </div>

      {open && (
        <div data-testid="approach-reasons" style={{ marginTop: t.space.sm }}>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: t.space.xs }}>
            {analysis.reasons.map((r, i) => (
              <li key={i} style={{ display: 'flex', gap: t.space.sm, fontSize: t.fontSize.sm, color: d.text, lineHeight: t.lineHeight.loose }}>
                <span aria-label={r.favours === 'loop' ? 'Points to Loop' : r.favours === 'excel' ? 'Points to a spreadsheet' : 'Note'} title={r.favours === 'loop' ? 'Points to Loop' : r.favours === 'excel' ? 'Points to a spreadsheet' : ''} style={{ color: r.favours === 'loop' ? d.success : d.textMuted, flexShrink: 0 }}>{MARK[r.favours]}</span>
                <span>{r.text}</span>
              </li>
            ))}
          </ul>
          <div style={{ ...small, marginTop: t.space.xs }}>● points to Loop · ○ points to a spreadsheet</div>
          {analysis.suggestions.length > 0 && (
            <div style={{ marginTop: t.space.md }}>
              <div style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: t.space.xs }}>To get more from system dynamics</div>
              <ul style={{ margin: 0, paddingLeft: '18px', fontSize: t.fontSize.sm, color: d.text, lineHeight: t.lineHeight.loose }}>
                {analysis.suggestions.map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
