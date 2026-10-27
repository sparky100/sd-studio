import { useMemo } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { SubHeading } from '../shared/Heading.jsx';
import { assessModel, stateWords } from '../../engine/assessModel.js';
import { validateModel } from '../../engine/validator.js';
import { summariseWarnings } from '../../engine/warningDimensions.js';
import { simulationSignature } from '../../engine/modelTests.js';
import ApproachCard from './ApproachCard.jsx';

const TONE = { good: 'success', attention: 'warning', problem: 'danger', unknown: 'textMuted' };

// Overview reads the same verdicts and saved half-step result as Assess.
// No simulation, convergence study or AI request is started here.
export default function AssessmentCard({ model, validation, result, resultContext, stepRun, onNavigateToTab, onReviewHealth }) {
  const { C: d } = useTheme();
  const checked = useMemo(() => validation || validateModel(model), [model, validation]);
  const runCurrent = !resultContext || (!resultContext.sliderRun && resultContext.signature === simulationSignature(model));
  const currentResult = runCurrent ? result : null;
  const stepCurrent = !!stepRun && runCurrent && stepRun.model === model && stepRun.baseline === result;
  const assessment = useMemo(
    () => assessModel(model, { validation: checked, result: currentResult, halvedResult: stepCurrent ? stepRun.result : null }),
    [model, checked, currentResult, stepCurrent, stepRun],
  );
  const groups = useMemo(() => summariseWarnings(checked).groups, [checked]);
  // These are the validator's existing Sound categories; evidence, drift,
  // data and readability are advisory dimensions, never execution gates.
  const execution = groups.filter(g => ['units', 'structure', 'simulation'].includes(g.key));
  const advisory = groups.filter(g => !['units', 'structure', 'simulation'].includes(g.key));
  const convergence = assessment.verdicts.robust.detail.convergence;
  const stepState = !stepRun ? 'Not assessed' : !stepCurrent ? 'Outdated' : convergence?.compared ? 'Current' : 'Not assessed';
  const stepTone = stepState !== 'Current' ? 'unknown' : convergence.over.length ? 'attention' : 'good';
  const stepSummary = !stepRun ? 'Check the step size in Assess.'
    : !stepCurrent ? 'The model or run has changed since the last check.'
      : !convergence?.compared ? 'The saved runs could not be compared. See Assess for details.'
        : convergence.over.length ? 'Results are sensitive to the step size.' : 'Results stayed consistent at half the step size.';
  const small = { fontSize: t.fontSize.xs, color: d.textMuted, lineHeight: t.lineHeight.loose };
  const button = { padding: '4px 10px', minHeight: 28, cursor: 'pointer', fontSize: t.fontSize.xs, borderRadius: t.radius.sm, border: `1px solid ${d.border}`, background: 'none', color: d.accent };
  const chip = state => ({
    padding: '1px 8px', borderRadius: t.radius.full, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold,
    background: t.alpha(d[TONE[state]], 0.15), color: d[TONE[state]],
  });

  function warnings(title, list, tone) {
    const count = list.reduce((n, g) => n + g.items.length, 0);
    if (!count) return null;
    return (
      <details style={{ ...small, borderTop: `1px solid ${d.border}`, paddingTop: t.space.sm, marginTop: t.space.sm }}>
        <summary style={{ color: d[tone], cursor: 'pointer' }}>{title} ({count})</summary>
        <p style={{ margin: `${t.space.xs} 0` }}>These do not block execution.</p>
        {list.map(g => (
          <div key={g.key}>
            <SubHeading>{g.label}</SubHeading>
            <ul style={{ margin: `${t.space.xs} 0`, paddingLeft: t.space.lg }}>
              {g.items.map((message, i) => <li key={i}>{message}</li>)}
            </ul>
          </div>
        ))}
      </details>
    );
  }

  return (
    <section data-testid="assessment-card" aria-label="Model Assessment" style={{ border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: t.page.gutter, background: d.surfaceAlt, minWidth: 0, overflowWrap: 'anywhere' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: t.space.sm, marginBottom: t.space.sm }}>
        <h2 style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.bold, color: d.text, margin: 0 }}>Model Assessment</h2>
        {onNavigateToTab && <button type="button" onClick={() => onNavigateToTab('execute', 'assess')} style={button}>Open Assessment</button>}
      </div>
      {[
        ['sound', 'Soundness'], ['readable', 'Readability'],
        ['robust', 'Robustness'], ['substantiated', 'Substantiation'],
      ].map(([key, title]) => {
        const entry = assessment.verdicts[key];
        return (
          <div key={key} style={{ borderTop: `1px solid ${d.border}`, padding: `${t.space.sm} 0` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, flexWrap: 'wrap' }}>
              <SubHeading>{title}</SubHeading>
              <span data-testid={`overview-assess-${key}`} style={chip(entry.state)}>{stateWords(entry.state)}</span>
            </div>
            <p style={{ ...small, margin: `${t.space.xs} 0 0` }}>{entry.headline}</p>
          </div>
        );
      })}
      <ApproachCard model={model} embedded readOnly />
      {result && !runCurrent && <p style={small}>{resultContext?.sliderRun ? 'The latest run is a slider preview.' : 'The latest run is out of date.'} Run the model again to assess its current behaviour.</p>}
      <div style={{ borderTop: `1px solid ${d.border}`, paddingTop: t.space.sm, marginTop: t.space.sm }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, flexWrap: 'wrap' }}>
          <SubHeading>Step Check</SubHeading>
          <span data-testid="overview-step-status" style={chip(stepTone)}>{stepState}</span>
        </div>
        <p style={{ ...small, margin: `${t.space.xs} 0 0` }}>{stepSummary}</p>
        {onNavigateToTab && <button type="button" onClick={() => onNavigateToTab('execute', 'assess')} style={{ ...button, marginTop: t.space.xs }}>View Step Check in Assess</button>}
      </div>
      {warnings('Execution warnings', execution, 'warning')}
      {warnings('Advisory information', advisory, 'textMuted')}
      {onReviewHealth && (checked.errors.length > 0 || checked.warnings.length > 0) && (
        <button type="button" onClick={onReviewHealth} style={{ ...button, marginTop: t.space.sm }}>Review in Model Health</button>
      )}
    </section>
  );
}
