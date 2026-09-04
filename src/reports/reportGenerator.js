// Generates a 7-section HTML report (print-to-PDF workflow).
// docx bundling has Vite compatibility issues; HTML + browser print is the v1.0 solution.
// See docs/decisions/ for the ADR.

import { detectLoops } from '../engine/loops.js';
import { computeLoopDominance } from '../engine/loopDominance.js';
import { callLLM } from '../llm/apiClient.js';
import { buildReportRecommendationsPrompt, parseReportRecommendations } from '../llm/prompts.js';
import { getModelImageDataUrl } from '../ui/visual-designer/canvasExport.js';
import { NODE_LABELS } from '../shared/nodeLabels.js';
import { formatDisplayNumber } from '../ui/shared/charts/formatValue.js';

// Every string below comes from user-editable model/run data (names,
// descriptions, narrative text, LLM-generated recommendations) — escape
// before interpolating into the HTML template so this report can't be a
// stored-XSS vector if it's ever rendered inline instead of only downloaded.
function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function generateReport(model, result, experimentConfig, runMeta) {
  const {
    runId, runLabel, engineVersion, seed, prnAlgorithm = 'mulberry32',
    runTimestamp, narrativeText, modelDescriptionText,
  } = runMeta;

  // Capture canvas image
  const imageDataUrl = await getModelImageDataUrl().catch(() => null);

  // Get recommendations — 4I (FN-29): grounded in 4G's own loop-dominance
  // shares for this result, same as AIInsightsPanel's Loops tab, so a
  // recommendation citing "R1 dominates" agrees with what the Loops panel
  // itself would show for this exact run.
  let recommendations = [];
  try {
    const extras = result ? { loopDominance: computeLoopDominance(model, result) } : {};
    const text = await callLLM(buildReportRecommendationsPrompt(model, result, extras), 700);
    recommendations = parseReportRecommendations(text);
  } catch (_) { /* graceful fallback */ }

  const loops = detectLoops(model);
  const allLoops = [...loops.reinforcing, ...loops.balancing];

  const date = new Date(runTimestamp || Date.now());
  const dateStr = date.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });

  // Output variable stats
  const varStats = [];
  const allVars = [...(model.stocks||[]), ...(model.flows||[]), ...(model.auxiliaries||[])];
  for (const [id, vals] of Object.entries(result?.timeSeries || {})) {
    const v = allVars.find(x => x.id === id);
    if (!v || vals.length === 0) continue;
    // Not Math.min/max(...vals): spreading a long time series as call
    // arguments blows V8's call-stack limit past roughly 100k elements.
    const min = vals.reduce((a, b) => Math.min(a, b), Infinity), max = vals.reduce((a, b) => Math.max(a, b), -Infinity), final = vals.at(-1);
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    varStats.push({ name: v.name, units: v.units || '—', min, max, mean, final });
  }

  // Goal status
  const goalRows = (model.goals || []).map(goal => {
    const v = allVars.find(x => x.id === goal.variableId);
    const vals = v ? (result?.timeSeries?.[goal.variableId] || []) : [];
    let actual = null;
    if (vals.length > 0) {
      if (goal.metric?.includes('final')) actual = vals.at(-1);
      else if (goal.metric?.includes('peak')) actual = vals.reduce((a, b) => Math.max(a, b), -Infinity);
      else if (goal.metric?.includes('mean')) actual = vals.reduce((a, b) => a + b, 0) / vals.length;
    }
    const ops = { '<': (a, t) => a < t, '<=': (a, t) => a <= t, '>': (a, t) => a > t, '>=': (a, t) => a >= t, '=': (a, t) => Math.abs(a - t) < 0.001 };
    const met = actual !== null && ops[goal.operator]?.(actual, goal.target);
    return { label: goal.label, target: `${goal.operator} ${goal.target}`, actual: actual != null ? formatDisplayNumber(actual) : 'N/A', met };
  });

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${esc(model.name)} — Simulation Report</title>
<style>
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #222; margin: 0; padding: 0; }
  .page { max-width: 800px; margin: 0 auto; padding: 40px; }
  h1 { color: #1A252F; }
  h2 { color: #2C3E50; border-bottom: 2px solid #E8E8E8; padding-bottom: 8px; margin-top: 32px; }
  table { width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 13px; }
  th { background: #F5F6FA; text-align: left; padding: 8px; border: 1px solid #ddd; }
  td { padding: 8px; border: 1px solid #ddd; }
  .cover { text-align: center; padding: 60px 0; }
  .confidential { color: #C0392B; font-weight: bold; font-size: 18px; }
  .provenance { background: #FEF9E7; border: 1px solid #F39C12; padding: 12px 16px; border-radius: 6px; font-size: 12px; }
  .rec { background: #EEF4FB; border-left: 4px solid #2E5C8A; padding: 12px 16px; margin: 12px 0; border-radius: 4px; }
  .rec .headline { font-weight: bold; }
  .goal-met { color: #27AE60; } .goal-miss { color: #C0392B; }
  .loop-r { color: #27AE60; font-weight: bold; } .loop-b { color: #E67E22; font-weight: bold; }
  @media print { .page { padding: 20px; } }
</style>
</head>
<body>
<div class="page">

<div class="cover">
  <h1>${esc(model.name)}</h1>
  <p style="font-size:20px;color:#555;">Simulation Analysis Report</p>
  <p>${esc(runLabel)}</p>
  <p>${dateStr}</p>
  <p>Prepared using Loop v${esc(engineVersion)}</p>
  <p class="confidential">CONFIDENTIAL</p>
</div>

<h2>1. Model Summary</h2>
${modelDescriptionText ? `<p>${esc(modelDescriptionText)}</p>` : model.description ? `<p>${esc(model.description)}</p>` : '<p><em>No model description available.</em></p>'}
<h3>Model Structure</h3>
<table><tr><th>Component</th><th>Count</th><th>Names</th></tr>
<tr><td>${NODE_LABELS.stock.plural}</td><td>${(model.stocks||[]).length}</td><td>${(model.stocks||[]).map(s=>esc(s.name)).join(', ')}</td></tr>
<tr><td>${NODE_LABELS.flow.plural}</td><td>${(model.flows||[]).length}</td><td>${(model.flows||[]).map(f=>esc(f.name)).join(', ')}</td></tr>
<tr><td>${NODE_LABELS.auxiliary.plural}</td><td>${(model.auxiliaries||[]).length}</td><td>${(model.auxiliaries||[]).map(a=>esc(a.name)).join(', ')}</td></tr>
<tr><td>${NODE_LABELS.constant.plural}</td><td>${(model.constants||[]).length}</td><td>${(model.constants||[]).map(c=>esc(c.name)).join(', ')}</td></tr>
<tr><td>Integration method</td><td colspan="2">${esc(experimentConfig?.integrationMethod?.toUpperCase())}</td></tr>
<tr><td>DT</td><td colspan="2">${esc(experimentConfig?.dt)}</td></tr>
</table>
${imageDataUrl ? `<h3>Model Diagram</h3><img src="${imageDataUrl}" style="max-width:100%;border:1px solid #ddd;" alt="Model diagram"><p style="font-size:12px;color:#888;">Figure 1: Model diagram</p>` : ''}
${allLoops.length > 0 ? `<h3>Feedback Loops</h3><ul>${allLoops.map(l => `<li class="loop-${l.type.toLowerCase()}">${esc(l.label)} (${l.type === 'R' ? 'Reinforcing' : 'Balancing'}): ${l.nodeIds.map(esc).join(' → ')}</li>`).join('')}</ul>` : ''}

<h2>2. Experiment Configuration</h2>
<table><tr><th>Parameter</th><th>Value</th></tr>
<tr><td>Stop time</td><td>${esc(experimentConfig?.stopTime)}</td></tr>
<tr><td>DT</td><td>${esc(experimentConfig?.dt)}</td></tr>
<tr><td>Integration method</td><td>${esc(experimentConfig?.integrationMethod)}</td></tr>
<tr><td>Warmup period</td><td>${esc(experimentConfig?.warmupPeriod)}</td></tr>
<tr><td>Seed</td><td>${esc(seed)}</td></tr>
<tr><td>PRNG algorithm</td><td>${esc(prnAlgorithm)}</td></tr>
<tr><td>Engine version</td><td>${esc(engineVersion)}</td></tr>
</table>

<h2>3. Results</h2>
${varStats.length > 0 ? `<table><tr><th>Variable</th><th>Units</th><th>Min</th><th>Max</th><th>Mean</th><th>Final</th></tr>${varStats.map(v => `<tr><td>${esc(v.name)}</td><td>${esc(v.units)}</td><td>${formatDisplayNumber(v.min)}</td><td>${formatDisplayNumber(v.max)}</td><td>${formatDisplayNumber(v.mean)}</td><td>${formatDisplayNumber(v.final)}</td></tr>`).join('')}</table>` : '<p><em>No output variables recorded.</em></p>'}
${goalRows.length > 0 ? `<h3>Goal Status</h3><table><tr><th>Goal</th><th>Target</th><th>Actual</th><th>Status</th></tr>${goalRows.map(g => `<tr><td>${esc(g.label)}</td><td>${esc(g.target)}</td><td>${esc(g.actual)}</td><td class="${g.met ? 'goal-met' : 'goal-miss'}">${g.met ? '✓ Met' : '✗ Missed'}</td></tr>`).join('')}</table>` : ''}

<h2>4. Narrative</h2>
${narrativeText ? `<p>${esc(narrativeText)}</p>` : '<p><em>Narrative not generated for this run.</em></p>'}

<h2>5. Statistical Notes</h2>
<p>Integration: ${esc(experimentConfig?.integrationMethod?.toUpperCase())} with DT = ${esc(experimentConfig?.dt)}. Warmup period: ${esc(experimentConfig?.warmupPeriod)} time units. PRNG: ${esc(prnAlgorithm)}, seed: ${esc(seed)}.</p>

<h2>6. Recommendations</h2>
${recommendations.length > 0
  ? recommendations.map((r, i) => `<div class="rec"><p class="headline">Priority ${esc(r.priority || i+1)}: ${esc(r.headline)}</p><p><strong>Finding:</strong> ${esc(r.finding)}</p><p><strong>Action:</strong> ${esc(r.action)}</p><p><strong>Expected impact:</strong> ${esc(r.expectedImpact)}</p><p style="font-size:12px;color:#777;font-style:italic;">Confidence: ${esc(r.confidence)}</p></div>`).join('')
  : '<p><em>Recommendations could not be generated for this run.</em></p>'}

<h2>7. Run Provenance</h2>
<div class="provenance">
<table><tr><th>Field</th><th>Value</th></tr>
<tr><td>Run ID</td><td>${esc(runId)}</td></tr>
<tr><td>Model name</td><td>${esc(model.name)}</td></tr>
<tr><td>Run label</td><td>${esc(runLabel)}</td></tr>
<tr><td>Run date</td><td>${dateStr}</td></tr>
<tr><td>Engine version</td><td>${esc(engineVersion)}</td></tr>
<tr><td>PRNG algorithm</td><td>${esc(prnAlgorithm)}</td></tr>
<tr><td>Seed</td><td>${esc(seed)}</td></tr>
</table>
<p style="font-style:italic;font-size:13px;">This report was generated from a run record stored in Loop. The model definition, experiment configuration, and results used to produce this report are preserved in the run record identified above.</p>
</div>

</div>
</body>
</html>`;

  return new Blob([html], { type: 'text/html' });
}
