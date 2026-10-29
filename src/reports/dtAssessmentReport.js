import { ENGINE_VERSION } from '../engine/engineVersion.js';
import { CONVERGENCE_REASON_TEXT } from '../engine/convergenceStudy.js';

export const dtAssessmentReasons = CONVERGENCE_REASON_TEXT;
export function worstPercentage(comparison) {
  const worst = comparison?.worstRelative || comparison?.worst;
  if (!comparison?.compared || !worst || !Number.isFinite(worst.maxAbsolute) || !Number.isFinite(worst.scale)) return null;
  return { ...worst, percent: worst.scale > 0 ? 100 * worst.maxAbsolute / worst.scale : 0 };
}
export const formatDifferencePercent = percent => percent.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 2 }) + '%';
export function dtOutputName(model, key) {
  const bracket = key.indexOf('[');
  const id = bracket === -1 ? key : key.slice(0, bracket);
  const variable = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])].find(v => v.id === id);
  return (variable?.name || id) + (bracket === -1 ? '' : key.slice(bracket));
}

export function buildDtAssessmentReport(model, report) {
  const ed = model.experimentDefaults || {};
  const escape = value => String(value).replace(/\|/g, '\\|').replace(/[\r\n]/g, ' ');
  const lines = [
    '# DT assessment', '', `Model: ${escape(model.name || 'Untitled model')}`,
    `Engine: ${ENGINE_VERSION}`,
    `Time range: ${ed.startTime ?? 0} to ${ed.stopTime ?? 100} ${ed.timeUnit || 'time units'}`,
    `Integration: ${ed.integrationMethod || 'rk4'}`, '',
    report.status === 'converged' ? `Suggested DT: ${report.recommendedDt}.` : `No DT recommendation. ${report.error || dtAssessmentReasons[report.reason] || report.reason || 'Results did not stabilise.'}`,
    '', 'Each percentage is the largest absolute difference across saved timestamps divided by that output’s largest absolute value across both runs. It is not percentage error against a known solution.', '',
    '| Coarse DT → fine DT | Worst difference | Output | Time of largest difference | Comparison |',
    '|---|---:|---|---:|---|',
  ];
  for (const comparison of report.comparisons || []) {
    const worst = worstPercentage(comparison);
    lines.push(`| ${comparison.coarseDt} → ${comparison.fineDt} | ${worst ? formatDifferencePercent(worst.percent) : '—'} | ${worst ? escape(dtOutputName(model, worst.variable)) : '—'} | ${worst?.time ?? '—'} | ${comparison.compared ? (comparison.acceptable ? 'Within tolerance' : 'Above tolerance') : `Not compared: ${escape(dtAssessmentReasons[comparison.reason] || comparison.reason)}`} |`);
  }
  lines.push('', `Tested DTs: ${(report.testedDts || []).join(', ') || 'none'}.`, '', 'Guidance on numerical stability, not proof of absolute accuracy.');
  return lines.join('\n') + '\n';
}
