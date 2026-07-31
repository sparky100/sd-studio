// Generates a 7-section HTML report (print-to-PDF workflow).
// docx bundling has Vite compatibility issues; HTML + browser print is the v1.0 solution.
// See docs/decisions/ for the ADR.

import { detectLoops } from '../engine/loops.js';
import { callLLM } from '../llm/apiClient.js';
import { buildReportRecommendationsPrompt, parseReportRecommendations } from '../llm/prompts.js';
import { getModelImageDataUrl } from '../ui/visual-designer/canvasExport.js';
import { NODE_LABELS } from '../shared/nodeLabels.js';

export async function generateReport(model, result, experimentConfig, runMeta) {
  const {
    runId, runLabel, engineVersion, seed, prnAlgorithm = 'mulberry32',
    runTimestamp, narrativeText, modelDescriptionText,
  } = runMeta;

  // Capture canvas image
  const imageDataUrl = await getModelImageDataUrl().catch(() => null);

  // Get recommendations
  let recommendations = [];
  try {
    const text = await callLLM(buildReportRecommendationsPrompt(model, result), 700);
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
    const min = Math.min(...vals), max = Math.max(...vals), final = vals.at(-1);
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
      else if (goal.metric?.includes('peak')) actual = Math.max(...vals);
      else if (goal.metric?.includes('mean')) actual = vals.reduce((a, b) => a + b, 0) / vals.length;
    }
    const ops = { '<': (a, t) => a < t, '<=': (a, t) => a <= t, '>': (a, t) => a > t, '>=': (a, t) => a >= t, '=': (a, t) => Math.abs(a - t) < 0.001 };
    const met = actual !== null && ops[goal.operator]?.(actual, goal.target);
    return { label: goal.label, target: `${goal.operator} ${goal.target}`, actual: actual?.toFixed(2) ?? 'N/A', met };
  });

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${model.name} — Simulation Report</title>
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
  <h1>${model.name}</h1>
  <p style="font-size:20px;color:#555;">Simulation Analysis Report</p>
  <p>${runLabel}</p>
  <p>${dateStr}</p>
  <p>Prepared using Loop v${engineVersion}</p>
  <p class="confidential">CONFIDENTIAL</p>
</div>

<h2>1. Model Summary</h2>
${modelDescriptionText ? `<p>${modelDescriptionText}</p>` : model.description ? `<p>${model.description}</p>` : '<p><em>No model description available.</em></p>'}
<h3>Model Structure</h3>
<table><tr><th>Component</th><th>Count</th><th>Names</th></tr>
<tr><td>${NODE_LABELS.stock.plural}</td><td>${(model.stocks||[]).length}</td><td>${(model.stocks||[]).map(s=>s.name).join(', ')}</td></tr>
<tr><td>${NODE_LABELS.flow.plural}</td><td>${(model.flows||[]).length}</td><td>${(model.flows||[]).map(f=>f.name).join(', ')}</td></tr>
<tr><td>${NODE_LABELS.auxiliary.plural}</td><td>${(model.auxiliaries||[]).length}</td><td>${(model.auxiliaries||[]).map(a=>a.name).join(', ')}</td></tr>
<tr><td>${NODE_LABELS.constant.plural}</td><td>${(model.constants||[]).length}</td><td>${(model.constants||[]).map(c=>c.name).join(', ')}</td></tr>
<tr><td>Integration method</td><td colspan="2">${experimentConfig?.integrationMethod?.toUpperCase()}</td></tr>
<tr><td>DT</td><td colspan="2">${experimentConfig?.dt}</td></tr>
</table>
${imageDataUrl ? `<h3>Model Diagram</h3><img src="${imageDataUrl}" style="max-width:100%;border:1px solid #ddd;" alt="Model diagram"><p style="font-size:12px;color:#888;">Figure 1: Model diagram</p>` : ''}
${allLoops.length > 0 ? `<h3>Feedback Loops</h3><ul>${allLoops.map(l => `<li class="loop-${l.type.toLowerCase()}">${l.label} (${l.type === 'R' ? 'Reinforcing' : 'Balancing'}): ${l.nodeIds.join(' → ')}</li>`).join('')}</ul>` : ''}

<h2>2. Experiment Configuration</h2>
<table><tr><th>Parameter</th><th>Value</th></tr>
<tr><td>Stop time</td><td>${experimentConfig?.stopTime}</td></tr>
<tr><td>DT</td><td>${experimentConfig?.dt}</td></tr>
<tr><td>Integration method</td><td>${experimentConfig?.integrationMethod}</td></tr>
<tr><td>Warmup period</td><td>${experimentConfig?.warmupPeriod}</td></tr>
<tr><td>Seed</td><td>${seed}</td></tr>
<tr><td>PRNG algorithm</td><td>${prnAlgorithm}</td></tr>
<tr><td>Engine version</td><td>${engineVersion}</td></tr>
</table>

<h2>3. Results</h2>
${varStats.length > 0 ? `<table><tr><th>Variable</th><th>Units</th><th>Min</th><th>Max</th><th>Mean</th><th>Final</th></tr>${varStats.map(v => `<tr><td>${v.name}</td><td>${v.units}</td><td>${v.min.toFixed(3)}</td><td>${v.max.toFixed(3)}</td><td>${v.mean.toFixed(3)}</td><td>${v.final.toFixed(3)}</td></tr>`).join('')}</table>` : '<p><em>No output variables recorded.</em></p>'}
${goalRows.length > 0 ? `<h3>Goal Status</h3><table><tr><th>Goal</th><th>Target</th><th>Actual</th><th>Status</th></tr>${goalRows.map(g => `<tr><td>${g.label}</td><td>${g.target}</td><td>${g.actual}</td><td class="${g.met ? 'goal-met' : 'goal-miss'}">${g.met ? '✓ Met' : '✗ Missed'}</td></tr>`).join('')}</table>` : ''}

<h2>4. Narrative</h2>
${narrativeText ? `<p>${narrativeText}</p>` : '<p><em>Narrative not generated for this run.</em></p>'}

<h2>5. Statistical Notes</h2>
<p>Integration: ${experimentConfig?.integrationMethod?.toUpperCase()} with DT = ${experimentConfig?.dt}. Warmup period: ${experimentConfig?.warmupPeriod} time units. PRNG: ${prnAlgorithm}, seed: ${seed}.</p>

<h2>6. Recommendations</h2>
${recommendations.length > 0
  ? recommendations.map((r, i) => `<div class="rec"><p class="headline">Priority ${r.priority || i+1}: ${r.headline}</p><p><strong>Finding:</strong> ${r.finding}</p><p><strong>Action:</strong> ${r.action}</p><p><strong>Expected impact:</strong> ${r.expectedImpact}</p><p style="font-size:12px;color:#777;font-style:italic;">Confidence: ${r.confidence}</p></div>`).join('')
  : '<p><em>Recommendations could not be generated for this run.</em></p>'}

<h2>7. Run Provenance</h2>
<div class="provenance">
<table><tr><th>Field</th><th>Value</th></tr>
<tr><td>Run ID</td><td>${runId}</td></tr>
<tr><td>Model name</td><td>${model.name}</td></tr>
<tr><td>Run label</td><td>${runLabel}</td></tr>
<tr><td>Run date</td><td>${dateStr}</td></tr>
<tr><td>Engine version</td><td>${engineVersion}</td></tr>
<tr><td>PRNG algorithm</td><td>${prnAlgorithm}</td></tr>
<tr><td>Seed</td><td>${seed}</td></tr>
</table>
<p style="font-style:italic;font-size:13px;">This report was generated from a run record stored in Loop. The model definition, experiment configuration, and results used to produce this report are preserved in the run record identified above and can be reproduced exactly using the Reproduce Run function.</p>
</div>

</div>
</body>
</html>`;

  return new Blob([html], { type: 'text/html' });
}
