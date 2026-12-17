import { useEffect, useMemo, useRef, useState } from 'react';
import t from '../shared/tokens.js';
import ApproachCard from '../overview/ApproachCard.jsx';
import { useTheme } from '../shared/ThemeContext.jsx';
import { assessModel, stateWords } from '../../engine/assessModel.js';
import { validateModel } from '../../engine/validator.js';
import { compareEmpiricalData } from '../../engine/compareData.js';
import { useSimulation } from './useSimulation.js';
import { runConfigFor } from './FitToDataPanel.jsx';
import { callLLM, isAiConfigured } from '../../llm/apiClient.js';
import { buildAssessmentPrompt, parseAssessmentNarration } from '../../llm/assessmentNarration.js';
import { designReviewFacts } from '../../engine/designReview.js';
import { buildDesignReviewPrompt, parseDesignReview } from '../../llm/designReviewNarration.js';

// Run → Assess: four questions about the model, answered separately, never
// averaged into a score.
//
//   Sound · Robust · Substantiated · Readable
//
// Each is its own verdict and shows the worst thing it found, because a score
// implies a precision these checks do not have, and "71/100" tells a modeller
// nothing about which question failed. "Not checked" is a real state: without
// a run, Robust is unknown, and that is not the same as fine.
//
// The only expensive check — halving DT — is a button, not something that
// happens when the tab opens. Everything else reads what is already on screen.

const VERDICTS = [
  { key: 'sound', title: 'Sound', question: 'Does it run, are the units coherent, are there dead ends?' },
  { key: 'robust', title: 'Robust', question: 'Did the behaviour survive the step size?' },
  { key: 'substantiated', title: 'Substantiated', question: 'Is anything behind the numbers?' },
  { key: 'readable', title: 'Readable', question: 'Can a reader follow the formulas?' },
];

const TONE = { good: 'success', attention: 'warning', problem: 'danger', unknown: 'textMuted' };

export default function AssessPanel({ model, result, stepRun, onStepRun }) {
  const { C: d } = useTheme();
  const validation = useMemo(() => validateModel(model), [model]);
  const sim = useSimulation();
  const [localHalvedRun, setLocalHalvedRun] = useState(null);
  // ModelDetail owns this same result when the panel is part of the app,
  // so Overview can read it after navigation without running another check.
  const halvedRun = onStepRun ? stepRun : localHalvedRun;
  const setHalvedRun = onStepRun || setLocalHalvedRun;
  const ranFor = useRef(null);
  const [narration, setNarration] = useState(null);
  const [narrationError, setNarrationError] = useState(null);
  const [narrating, setNarrating] = useState(false);
  const [review, setReview] = useState(null);
  const [reviewError, setReviewError] = useState(null);
  const [reviewing, setReviewing] = useState(false);

  // The DT/2 result belongs to its model and baseline run. Retain it for
  // Overview, but exclude it from verdicts after either input changes.
  useEffect(() => {
    if (!sim.result || !ranFor.current) return;
    setHalvedRun({ ...ranFor.current, result: sim.result });
  }, [sim.result, setHalvedRun]);

  const halved = halvedRun && halvedRun.model === model && halvedRun.baseline === result ? halvedRun.result : null;
  // The fit against any attached data, so Substantiated can judge it.
  const comparison = useMemo(() => (result ? compareEmpiricalData(model, result) : null), [model, result]);
  const assessment = useMemo(
    () => assessModel(model, { validation, result, halvedResult: halved, comparison }),
    [model, validation, result, halved, comparison],
  );

  function checkStepSize() {
    const dt = model?.experimentDefaults?.dt;
    if (!(dt > 0)) return;
    ranFor.current = { model, baseline: result };
    setHalvedRun(null);
    sim.run(JSON.parse(JSON.stringify(model)), { ...runConfigFor(model), dt: dt / 2 });
  }

  async function explain() {
    setNarrating(true);
    setNarrationError(null);
    try {
      const text = await callLLM(buildAssessmentPrompt(model, assessment), 500);
      setNarration(parseAssessmentNarration(text, assessment.findings));
    } catch (e) {
      setNarrationError(e?.message || 'Analysis unavailable. Try again.');
    } finally {
      setNarrating(false);
    }
  }

  // The design review reads the same findings the verdicts above show, plus
  // the few design facts nothing else states. Deterministic list first; the
  // AI write-up is optional and may only cite it.
  const design = useMemo(() => designReviewFacts(model, { assessment, result }), [model, assessment, result]);

  async function reviewDesign() {
    setReviewing(true);
    setReviewError(null);
    try {
      const text = await callLLM(buildDesignReviewPrompt(model, design), 600);
      setReview(parseDesignReview(text, design.findings));
    } catch (e) {
      setReviewError(e?.message || 'Review unavailable. Try again.');
    } finally {
      setReviewing(false);
    }
  }

  const mutedStyle = { fontSize: t.fontSize.xs, color: d.textMuted };
  const chip = state => ({
    flexShrink: 0, padding: '1px 8px', borderRadius: t.radius.full,
    fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold,
    background: t.alpha(d[TONE[state]] || d.textMuted, 0.15),
    color: d[TONE[state]] || d.textMuted,
    whiteSpace: 'nowrap',
  });

  return (
    <div style={{ padding: t.page.gutter, maxWidth: 860 }}>
      <div style={{ fontSize: t.fontSize.base, fontWeight: t.fontWeight.bold, color: d.text }}>Assess this model</div>
      <div style={{ ...mutedStyle, marginBottom: t.space.md }}>
        Four separate questions. No score, and nothing here blocks a run or a save.
      </div>

      <ApproachCard model={model} embedded />

      {VERDICTS.map(v => {
        const entry = assessment.verdicts?.[v.key];
        if (!entry) return null;
        const shown = entry.findings
          .slice(0, 3)
          // Belt and braces: a headline that happens to equal the first finding
          // must not print the same sentence twice.
          .filter((f, i) => !(i === 0 && f.message === entry.headline));
        return (
          <div
            key={v.key}
            data-testid={`assess-verdict-${v.key}`}
            style={{
              borderTop: `1px solid ${d.border}`, padding: `${t.space.sm} 0`,
              display: 'flex', flexDirection: 'column', gap: 4,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, flexWrap: 'wrap' }}>
              <span style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text, minWidth: 110 }}>{v.title}</span>
              <span style={chip(entry.state)} data-testid={`assess-state-${v.key}`}>{stateWords(entry.state)}</span>
              <span style={{ ...mutedStyle, flex: 1, minWidth: 160 }}>{v.question}</span>
            </div>
            <div style={{ fontSize: t.fontSize.sm, color: d.text }}>{entry.headline}</div>
            {shown.map(f => (
              <div key={f.id} style={{ ...mutedStyle, paddingLeft: t.space.sm }}>{f.message}</div>
            ))}
            {entry.findings.length > shown.length && (
              <div style={{ ...mutedStyle, paddingLeft: t.space.sm }}>
                {`and ${entry.findings.length - shown.length} more`}
              </div>
            )}
            {v.key === 'robust' && result && model?.experimentDefaults?.dt > 0 && (
              <div style={{ paddingLeft: t.space.sm }}>
                <button
                  onClick={checkStepSize}
                  disabled={sim.status === 'running'}
                  data-testid="assess-check-step"
                  title="Runs the model again at half the step size and compares the two"
                  style={{
                    padding: '4px 10px', minHeight: '28px', cursor: sim.status === 'running' ? 'default' : 'pointer',
                    fontSize: t.fontSize.xs, borderRadius: t.radius.sm,
                    border: `1px solid ${d.border}`, background: 'none', color: d.text,
                  }}
                >
                  {sim.status === 'running' ? 'Running at half the step…' : halved ? 'Check again at half the step' : 'Check the step size'}
                </button>
                {sim.error && <span style={{ ...mutedStyle, color: d.danger, marginLeft: t.space.sm }}>{sim.error}</span>}
              </div>
            )}
          </div>
        );
      })}

      <div style={{ ...mutedStyle, marginTop: t.space.md }}>
        {`${assessment.findings.length} finding${assessment.findings.length === 1 ? '' : 's'} in total. Readability notes are editable in Design → Model → Readability.`}
      </div>

      {assessment.findings.length > 0 && isAiConfigured() && (
        <div style={{ marginTop: t.space.sm }} data-testid="assess-narration">
          <button
            type="button"
            onClick={explain}
            disabled={narrating}
            style={{
              padding: '4px 10px', minHeight: '28px', cursor: narrating ? 'default' : 'pointer',
              fontSize: t.fontSize.xs, borderRadius: t.radius.sm,
              border: `1px solid ${d.border}`, background: 'none', color: d.text,
            }}
          >{narrating ? 'Explaining…' : narration ? 'Explain again' : 'Explain these findings'}</button>
          <span style={{ ...mutedStyle, marginLeft: t.space.sm }}>
            The wording is the AI's; every point it makes cites a finding above.
          </span>
          {narrationError && (
            <div style={{ ...mutedStyle, color: d.danger, marginTop: t.space.xs }}>{narrationError}</div>
          )}
          {narration && narration.paragraphs.map((p, i) => (
            <div key={i} style={{ fontSize: t.fontSize.sm, color: d.text, marginTop: t.space.sm, lineHeight: t.lineHeight.loose }}>
              {p.text}
              <span style={{ ...mutedStyle, marginLeft: t.space.xs }}>{p.ids.join(', ')}</span>
            </div>
          ))}
          {narration && narration.dropped > 0 && (
            <div style={{ ...mutedStyle, marginTop: t.space.xs }}>
              {`${narration.dropped} paragraph${narration.dropped === 1 ? '' : 's'} dropped — it made a point the findings do not support.`}
            </div>
          )}
        </div>
      )}
      <div style={{ borderTop: `1px solid ${d.border}`, marginTop: t.space.md, paddingTop: t.space.sm }} data-testid="design-review">
        <div style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text }}>Design review</div>
        <div style={{ ...mutedStyle, marginBottom: t.space.xs }}>
          Is the boundary, the reference mode and the structure right? Ranked, and limited to what the app can check.
        </div>
        {design.findings.filter(f => f.area !== 'quality').map(f => (
          <div key={f.id} style={{ fontSize: t.fontSize.sm, color: d.text, padding: '2px 0' }}>
            <span style={{ ...mutedStyle, marginRight: t.space.xs }}>{f.area}</span>{f.message}
          </div>
        ))}
        {design.findings.some(f => f.area === 'quality') && <div style={mutedStyle}>The findings above (runnability, numerics, evidence) are part of this review too.</div>}
        {design.facts.omitted > 0 && <div style={mutedStyle}>{`and ${design.facts.omitted} more`}</div>}
        <div style={{ ...mutedStyle, marginTop: t.space.xs }}>Not checked: {design.notChecked.join(' ')}</div>
        {isAiConfigured() && design.findings.length > 0 && (
          <div style={{ marginTop: t.space.sm }}>
            <button
              type="button"
              onClick={reviewDesign}
              disabled={reviewing}
              data-testid="design-review-button"
              style={{
                padding: '4px 10px', minHeight: '28px', cursor: reviewing ? 'default' : 'pointer',
                fontSize: t.fontSize.xs, borderRadius: t.radius.sm,
                border: `1px solid ${d.border}`, background: 'none', color: d.text,
              }}
            >{reviewing ? 'Reviewing…' : review ? 'Review again' : 'Write the design review'}</button>
            <span style={{ ...mutedStyle, marginLeft: t.space.sm }}>
              The wording is the AI's; every point it makes cites a finding above.
            </span>
            {reviewError && <div style={{ ...mutedStyle, color: d.danger, marginTop: t.space.xs }}>{reviewError}</div>}
            {review && review.paragraphs.map((p, i) => (
              <div key={i} style={{ fontSize: t.fontSize.sm, color: d.text, marginTop: t.space.sm, lineHeight: t.lineHeight.loose }}>
                {p.text}
                <span style={{ ...mutedStyle, marginLeft: t.space.xs }}>{p.ids.join(', ')}</span>
              </div>
            ))}
            {review && review.dropped > 0 && (
              <div style={{ ...mutedStyle, marginTop: t.space.xs }}>
                {`${review.dropped} paragraph${review.dropped === 1 ? '' : 's'} dropped — it made a point the findings do not support.`}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
