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
import { critiqueFacts, critiqueDominance } from '../../engine/modelCritique.js';
import { buildCritiquePrompt, parseCritique } from '../../llm/modelCritiqueNarration.js';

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

// A fold header: chevron, title and a count or chip on one line, same type
// ladder everywhere (12px semibold title, 12px body, 11px muted hints).
function Fold({ title, open, onToggle, right, children, testId }) {
  const { C: d } = useTheme();
  return (
    <div data-testid={testId} style={{ borderTop: `1px solid ${d.border}` }}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: t.space.sm, flexWrap: 'wrap',
          padding: `${t.space.sm} 0`, background: 'none', border: 'none', cursor: 'pointer',
          textAlign: 'left', font: 'inherit', color: d.text,
        }}
      >
        <span aria-hidden style={{ fontSize: '10px', color: d.textMuted, width: 10, flexShrink: 0 }}>{open ? '▾' : '▸'}</span>
        <span style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, minWidth: 96 }}>{title}</span>
        {right}
      </button>
      {children}
    </div>
  );
}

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
  const [critiqueText, setCritiqueText] = useState(null);
  const [critiqueError, setCritiqueError] = useState(null);
  const [critiquing, setCritiquing] = useState(false);
  // Each verdict's findings and the design review start folded; the headline
  // of every verdict is always visible.
  const [openKeys, setOpenKeys] = useState({});
  const toggleKey = key => setOpenKeys(o => ({ ...o, [key]: !o[key] }));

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

  // The critique against the method reads the same findings plus which loop
  // was in charge. The loop analysis is only worked out once the fold is open.
  const critiqueOpen = !!openKeys.critique;
  const critique = useMemo(() => {
    if (!critiqueOpen) return null;
    return critiqueFacts(model, { assessment, result, dominance: critiqueDominance(model, result) });
  }, [critiqueOpen, model, assessment, result]);

  const assessmentIds = useMemo(() => new Set((assessment.findings || []).map(f => f.id)), [assessment]);

  async function writeCritique() {
    setCritiquing(true);
    setCritiqueError(null);
    try {
      const text = await callLLM(buildCritiquePrompt(model, critique), 900);
      setCritiqueText(parseCritique(text, critique.findings));
    } catch (e) {
      setCritiqueError(e?.message || 'Critique unavailable. Try again.');
    } finally {
      setCritiquing(false);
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
    <div style={{ width: '100%', textAlign: 'left', fontFamily: t.fontFamily }}>
      <div style={{ ...mutedStyle, marginBottom: t.space.sm }}>
        Four checks on this model. No score, and nothing here blocks a run or a save.
      </div>

      {VERDICTS.map(v => {
        const entry = assessment.verdicts?.[v.key];
        if (!entry) return null;
        const shown = entry.findings
          .slice(0, 3)
          // Belt and braces: a headline that happens to equal the first finding
          // must not print the same sentence twice.
          .filter((f, i) => !(i === 0 && f.message === entry.headline));
        const open = !!openKeys[v.key];
        return (
          <Fold
            key={v.key}
            testId={`assess-verdict-${v.key}`}
            title={v.title}
            open={open}
            onToggle={() => toggleKey(v.key)}
            right={(
              <>
                <span style={chip(entry.state)} data-testid={`assess-state-${v.key}`}>{stateWords(entry.state)}</span>
                <span style={{ ...mutedStyle, flex: 1, minWidth: 160 }}>{v.question}</span>
              </>
            )}
          >
            <div style={{ paddingLeft: 18, paddingBottom: t.space.sm, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ fontSize: t.fontSize.sm, color: d.text }}>{entry.headline}</div>
              {open && shown.map(f => (
                <div key={f.id} style={{ fontSize: t.fontSize.sm, color: d.textMuted, paddingLeft: t.space.sm }}>{f.message}</div>
              ))}
              {open && entry.findings.length > shown.length && (
                <div style={{ ...mutedStyle, paddingLeft: t.space.sm }}>
                  {`and ${entry.findings.length - shown.length} more`}
                </div>
              )}
              {v.key === 'robust' && result && model?.experimentDefaults?.dt > 0 && (
                <div>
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
          </Fold>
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
          {narrationError && (
            <div style={{ ...mutedStyle, color: d.danger, marginTop: t.space.xs }}>{narrationError}</div>
          )}
          {narration && narration.paragraphs.map((p, i) => (
            <div key={i} style={{ fontSize: t.fontSize.sm, color: d.text, marginTop: t.space.sm, lineHeight: t.lineHeight.normal }}>
              {p.text}
              <span style={{ ...mutedStyle, marginLeft: t.space.xs }}>{p.ids.join(', ')}</span>
            </div>
          ))}
          {narration && narration.paragraphs.length === 0 && (
            <div style={{ ...mutedStyle, marginTop: t.space.xs }}>No write-up available. The findings above stand on their own.</div>
          )}
        </div>
      )}
      <Fold
        testId="design-review"
        title="Design review"
        open={!!openKeys.design}
        onToggle={() => toggleKey('design')}
        right={<span style={{ ...mutedStyle, flex: 1, minWidth: 160 }}>Is the boundary, the reference mode and the structure right? Ranked, and limited to what the app can check.</span>}
      >
      {openKeys.design && <div style={{ paddingLeft: 18, paddingBottom: t.space.sm }}>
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
            {reviewError && <div style={{ ...mutedStyle, color: d.danger, marginTop: t.space.xs }}>{reviewError}</div>}
            {review && review.paragraphs.map((p, i) => (
              <div key={i} style={{ fontSize: t.fontSize.sm, color: d.text, marginTop: t.space.sm, lineHeight: t.lineHeight.normal }}>
                {p.text}
                <span style={{ ...mutedStyle, marginLeft: t.space.xs }}>{p.ids.join(', ')}</span>
              </div>
            ))}
            {review && review.paragraphs.length === 0 && (
              <div style={{ ...mutedStyle, marginTop: t.space.xs }}>No write-up available. The list above stands on its own.</div>
            )}
          </div>
        )}
      </div>}
      </Fold>

      <Fold
        testId="model-critique"
        title="Critique against the method"
        open={critiqueOpen}
        onToggle={() => toggleKey('critique')}
        right={<span style={{ ...mutedStyle, flex: 1, minWidth: 160 }}>Purpose, boundary, reference mode, feedback, behaviour and testing, from the findings above and nothing else.</span>}
      >
      {critiqueOpen && critique && <div style={{ paddingLeft: 18, paddingBottom: t.space.sm }}>
        {critique.sections.map(sec => (
          <div key={sec.key} data-testid={`critique-${sec.key}`} style={{ padding: '2px 0' }}>
            <div style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text }}>{sec.title}</div>
            {sec.ids.length === 0 && <div style={mutedStyle}>Nothing found. That is not the same as sound: see what was not checked.</div>}
            {/* The assessor's own findings are printed once, above; here they are counted. */}
            {critique.findings.filter(f => f.section === sec.key && !assessmentIds.has(f.id)).map(f => (
              <div key={f.id} style={{ fontSize: t.fontSize.sm, color: d.text, padding: '1px 0' }}>{f.message}</div>
            ))}
            {sec.ids.filter(id => assessmentIds.has(id)).length > 0 && (
              <div style={mutedStyle}>{`${sec.ids.filter(id => assessmentIds.has(id)).length} finding${sec.ids.filter(id => assessmentIds.has(id)).length === 1 ? '' : 's'} from the four checks above ${sec.ids.filter(id => assessmentIds.has(id)).length === 1 ? 'is' : 'are'} part of this.`}</div>
            )}
          </div>
        ))}
        {critique.facts.omitted > 0 && <div style={mutedStyle}>{`and ${critique.facts.omitted} more`}</div>}
        <div style={{ ...mutedStyle, marginTop: t.space.xs }}>Not checked: {critique.notChecked.join(' ')}</div>
        {isAiConfigured() && critique.findings.length > 0 && (
          <div style={{ marginTop: t.space.sm }}>
            <button
              type="button"
              onClick={writeCritique}
              disabled={critiquing}
              data-testid="critique-button"
              style={{
                padding: '4px 10px', minHeight: '28px', cursor: critiquing ? 'default' : 'pointer',
                fontSize: t.fontSize.xs, borderRadius: t.radius.sm,
                border: `1px solid ${d.border}`, background: 'none', color: d.text,
              }}
            >{critiquing ? 'Writing…' : critiqueText ? 'Write again' : 'Write the critique'}</button>
            {critiqueError && <div style={{ ...mutedStyle, color: d.danger, marginTop: t.space.xs }}>{critiqueError}</div>}
            {critiqueText && critiqueText.paragraphs.map((p, i) => (
              <div key={i} data-testid="critique-paragraph" style={{ fontSize: t.fontSize.sm, color: d.text, marginTop: t.space.sm, lineHeight: t.lineHeight.normal }}>
                {p.text}
                <span style={{ ...mutedStyle, marginLeft: t.space.xs }}>{p.ids.join(', ')}</span>
              </div>
            ))}
            {critiqueText && critiqueText.dropped > 0 && (
              <div style={{ ...mutedStyle, marginTop: t.space.xs }}>{`${critiqueText.dropped} paragraph${critiqueText.dropped === 1 ? '' : 's'} left out: not backed by the findings above.`}</div>
            )}
            {critiqueText && critiqueText.paragraphs.length === 0 && (
              <div style={{ ...mutedStyle, marginTop: t.space.xs }}>No write-up available. The list above stands on its own.</div>
            )}
          </div>
        )}
      </div>}
      </Fold>

      {/* Not a check on the model: a question about the choice of tool. Last,
          and folded, so the four verdicts lead. */}
      <Fold
        testId="approach-fold"
        title="Is Loop the right tool?"
        open={!!openKeys.approach}
        onToggle={() => toggleKey('approach')}
        right={<span style={{ ...mutedStyle, flex: 1, minWidth: 160 }}>Loop or a spreadsheet: what the model's structure suggests.</span>}
      >
        {openKeys.approach && <div style={{ paddingLeft: 18 }}><ApproachCard model={model} embedded /></div>}
      </Fold>
    </div>
  );
}