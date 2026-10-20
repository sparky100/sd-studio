// Model documentation — a per-variable listing enriched with the evidence
// and assumptions that back it.
//
// This is the deliverable the evidence layer (ADR-017) has been building
// towards. A model with backing links is more auditable than one without,
// but until the backing links are *readable by someone who did not build
// the model*, the provenance graph only pays for itself inside Loop. This
// turns it into a document: every variable, what it is, what it does, and
// what backs it.
//
// Pure module: no DOM, no Supabase. The browser-side download/print
// triggers live in src/reports/reportDownload.js and the UI wiring in
// src/ui/execute/ReportActions.jsx.

// The kinds of element a variable can be, in the order a reader wants
// them: the accumulation backbone first, then what moves it, then what is
// derived, then what is assumed.
const KIND_ORDER = ['stock', 'flow', 'auxiliary', 'constant'];

const KIND_LABEL = {
  stock: 'Stock',
  flow: 'Flow',
  auxiliary: 'Auxiliary',
  constant: 'Constant',
};

// The backing-link target types, and the label each one gets in the
// documentation. A variable is backed as a 'stock', 'flow' or 'variable'
// depending on its kind (see EvidenceCoveragePanel.jsx's own mapping,
// which this mirrors).
const TARGET_TYPE_LABEL = {
  stock: 'Stock',
  flow: 'Flow',
  variable: 'Variable',
  causal_link: 'Causal link',
  reference_mode: 'Reference mode',
  feedback_loop: 'Feedback loop',
};

function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// The equation a reader should see for a variable of each kind: a stock
// is defined by its initial condition, a flow and an auxiliary by their
// equation, a constant by its value.
function equationFor(v, kind) {
  if (kind === 'stock') return v.initialEquation || '';
  if (kind === 'flow') return v.equation || '';
  if (kind === 'auxiliary') return v.equation || '';
  if (kind === 'constant') return v.value === undefined || v.value === null ? '' : String(v.value);
  return '';
}

// A one-line description of what backs a record, for the documentation's
// per-variable listing.
function backingDetail(record, recordType) {
  if (recordType === 'assumption') {
    const bits = [record.text || ''];
    if (record.contested) bits.push('(contested)');
    if (record.confidence) bits.push(`(confidence: ${record.confidence})`);
    return bits.filter(Boolean).join(' ');
  }
  const bits = [record.description || ''];
  if (record.type) bits.push(`[${String(record.type).replace(/_/g, ' ')}]`);
  if (record.source) bits.push(`— ${record.source}`);
  return bits.filter(Boolean).join(' ');
}

/**
 * Builds the structured documentation for a model.
 *
 * Returns a plain object — no formatting decisions — so the Markdown and
 * HTML renderers below can present the same facts without either of them
 * owning the data.
 */
export function buildModelDocumentation(model) {
  const m = model || {};
  const stocks = m.stocks || [];
  const flows = m.flows || [];
  const auxiliaries = m.auxiliaries || [];
  const constants = m.constants || [];
  const evidence = m.evidence || [];
  const assumptions = m.assumptions || [];
  const backingLinks = m.backingLinks || [];

  const evidenceById = new Map(evidence.map(e => [e.id, e]));
  const assumptionById = new Map(assumptions.map(a => [a.id, a]));

  const nameOf = id => {
    for (const group of [stocks, flows, auxiliaries, constants]) {
      const found = group.find(v => v.id === id);
      if (found) return found.name;
    }
    return id;
  };

  const subModelName = id => (m.subModels || []).find(sm => sm.id === id)?.name || null;

  // The backing links that point at one target, resolved to a readable
  // description. Sorted evidence-first, then by id, so the listing order
  // is stable across regenerations (a document that reshuffles itself
  // between runs is a document nobody trusts).
  const backingFor = (targetType, targetId) => backingLinks
    .filter(bl => bl.targetType === targetType && bl.targetId === targetId)
    .map(bl => {
      const isEvidence = bl.recordType === 'evidence';
      const record = isEvidence ? evidenceById.get(bl.recordId) : assumptionById.get(bl.recordId);
      if (!record) return null;
      return {
        recordType: bl.recordType,
        id: record.id,
        detail: backingDetail(record, bl.recordType),
        contested: !!record.contested,
        strength: record.strength || null,
        source: record.source || null,
        dateCaptured: record.dateCaptured || null,
      };
    })
    .filter(Boolean)
    .sort((a, b) => (a.recordType === b.recordType ? String(a.id).localeCompare(String(b.id)) : a.recordType === 'evidence' ? -1 : 1));

  const variables = [];
  for (const [kind, group] of [['stock', stocks], ['flow', flows], ['auxiliary', auxiliaries], ['constant', constants]]) {
    for (const v of group) {
      const targetType = kind === 'stock' ? 'stock' : kind === 'flow' ? 'flow' : 'variable';
      variables.push({
        id: v.id,
        kind,
        kindLabel: KIND_LABEL[kind],
        name: v.name,
        units: v.units || '',
        description: v.description || '',
        equation: equationFor(v, kind),
        min: v.min,
        max: v.max,
        subModel: subModelName(v.subModelId),
        inflows: kind === 'stock' ? flows.filter(f => f.destStockId === v.id).map(f => f.name) : [],
        outflows: kind === 'stock' ? flows.filter(f => f.sourceStockId === v.id).map(f => f.name) : [],
        backing: backingFor(targetType, v.id),
      });
    }
  }

  const causalLinks = (m.causalLinks || []).map(l => ({
    id: l.id,
    from: nameOf(l.fromId),
    to: nameOf(l.toId),
    polarity: l.polarity || '?',
    description: l.description || '',
    backing: backingFor('causal_link', l.id),
  }));

  const goals = (m.goals || []).map(g => ({
    label: g.label || nameOf(g.variableId),
    variable: nameOf(g.variableId),
    metric: g.metric || 'final',
    operator: g.operator || '',
    target: g.target,
  }));

  const subModels = (m.subModels || []).map(sm => ({
    name: sm.name,
    color: sm.color || null,
    members: [
      ...stocks.filter(v => v.subModelId === sm.id).map(v => v.name),
      ...flows.filter(v => v.subModelId === sm.id).map(v => v.name),
      ...auxiliaries.filter(v => v.subModelId === sm.id).map(v => v.name),
      ...constants.filter(v => v.subModelId === sm.id).map(v => v.name),
    ],
  }));

  // Coverage: how much of the model is actually backed. This is the
  // number an auditor asks for first.
  const totalTargets = variables.length + causalLinks.length;
  const backedTargets = variables.filter(v => v.backing.length > 0).length
    + causalLinks.filter(l => l.backing.length > 0).length;

  return {
    name: m.name || 'Untitled model',
    description: m.description || '',
    notes: m.notes || '',
    generatedAt: new Date().toISOString(),
    counts: {
      stocks: stocks.length,
      flows: flows.length,
      auxiliaries: auxiliaries.length,
      constants: constants.length,
      tableFunctions: (m.tableFunctions || []).length,
      causalLinks: causalLinks.length,
      goals: goals.length,
      evidence: evidence.length,
      assumptions: assumptions.length,
      subModels: subModels.length,
    },
    coverage: { backed: backedTargets, total: totalTargets },
    variables,
    causalLinks,
    goals,
    subModels,
    evidence: evidence.map(e => ({
      id: e.id,
      type: e.type || 'data',
      description: e.description || '',
      source: e.source || '',
      strength: e.strength || '',
      dateCaptured: e.dateCaptured || '',
      pointCount: (e.dataPoints || []).length,
    })),
    assumptions: assumptions.map(a => ({
      id: a.id,
      text: a.text || '',
      contested: !!a.contested,
      confidence: a.confidence || '',
    })),
  };
}

// ── Markdown ──────────────────────────────────────────────────────────────────

/**
 * Renders the documentation as Markdown — the pasteable, diffable,
 * repository-friendly form. This is what goes in a commit message, a
 * review, or an email to a colleague who does not have Loop.
 */
export function modelDocumentationMarkdown(doc) {
  if (!doc) return '';
  const out = [];
  const pct = doc.coverage.total > 0
    ? Math.round((doc.coverage.backed / doc.coverage.total) * 100)
    : 0;

  out.push(`# ${doc.name}`);
  out.push('');
  if (doc.description) {
    out.push(doc.description);
    out.push('');
  }
  out.push(`_Model documentation generated ${new Date(doc.generatedAt).toLocaleString('en-GB')}._`);
  out.push('');
  out.push('## Summary');
  out.push('');
  out.push('| | |');
  out.push('|---|---|');
  out.push(`| Stocks | ${doc.counts.stocks} |`);
  out.push(`| Flows | ${doc.counts.flows} |`);
  out.push(`| Auxiliaries | ${doc.counts.auxiliaries} |`);
  out.push(`| Constants | ${doc.counts.constants} |`);
  out.push(`| Causal links | ${doc.counts.causalLinks} |`);
  out.push(`| Goals | ${doc.counts.goals} |`);
  out.push(`| Evidence records | ${doc.counts.evidence} |`);
  out.push(`| Assumptions | ${doc.counts.assumptions} |`);
  out.push(`| Sub-models | ${doc.counts.subModels} |`);
  out.push(`| Elements with backing evidence | ${doc.coverage.backed} of ${doc.coverage.total} (${pct}%) |`);
  out.push('');

  if (doc.subModels.length > 0) {
    out.push('## Sub-models');
    out.push('');
    for (const sm of doc.subModels) {
      out.push(`- **${sm.name}** — ${sm.members.length ? sm.members.join(', ') : '(no members)'}`);
    }
    out.push('');
  }

  out.push('## Variables');
  out.push('');
  let currentKind = null;
  for (const v of doc.variables) {
    if (v.kind !== currentKind) {
      currentKind = v.kind;
      out.push(`### ${KIND_LABEL[currentKind]}s`);
      out.push('');
    }
    out.push(`#### ${v.name}${v.units ? ` (${v.units})` : ''}`);
    out.push('');
    if (v.description) {
      out.push(v.description);
      out.push('');
    }
    if (v.equation) out.push(`- **${v.kind === 'constant' ? 'Value' : v.kind === 'stock' ? 'Initial' : 'Equation'}:** \`${v.equation}\``);
    if (v.min !== undefined && v.min !== null) out.push(`- **Minimum:** ${v.min}`);
    if (v.max !== undefined && v.max !== null) out.push(`- **Maximum:** ${v.max}`);
    if (v.inflows.length) out.push(`- **Inflows:** ${v.inflows.join(', ')}`);
    if (v.outflows.length) out.push(`- **Outflows:** ${v.outflows.join(', ')}`);
    if (v.subModel) out.push(`- **Sub-model:** ${v.subModel}`);
    if (v.backing.length === 0) {
      out.push('- **Backing:** _none recorded_');
    } else {
      for (const b of v.backing) {
        const label = b.recordType === 'evidence' ? 'Evidence' : 'Assumption';
        out.push(`- **${label}:** ${b.detail}`);
      }
    }
    out.push('');
  }

  if (doc.causalLinks.length > 0) {
    out.push('## Causal links');
    out.push('');
    out.push('| From | To | Polarity | Backing |');
    out.push('|---|---|---|---|');
    for (const l of doc.causalLinks) {
      const backing = l.backing.length ? l.backing.map(b => b.recordType === 'evidence' ? 'Evidence' : 'Assumption').join(', ') : '_none_';
      out.push(`| ${l.from} | ${l.to} | ${l.polarity} | ${backing} |`);
    }
    out.push('');
  }

  if (doc.goals.length > 0) {
    out.push('## Goals');
    out.push('');
    for (const g of doc.goals) {
      out.push(`- **${g.label}** — ${g.variable} ${g.metric} ${g.operator} ${g.target}`);
    }
    out.push('');
  }

  if (doc.evidence.length > 0) {
    out.push('## Evidence');
    out.push('');
    for (const e of doc.evidence) {
      const bits = [e.description];
      if (e.source) bits.push(`— ${e.source}`);
      if (e.dateCaptured) bits.push(`(captured ${e.dateCaptured})`);
      if (e.pointCount) bits.push(`(${e.pointCount} data point${e.pointCount === 1 ? '' : 's'})`);
      out.push(`- **${e.type}** — ${bits.filter(Boolean).join(' ')}`);
    }
    out.push('');
  }

  if (doc.assumptions.length > 0) {
    out.push('## Assumptions');
    out.push('');
    for (const a of doc.assumptions) {
      const bits = [a.text];
      if (a.contested) bits.push('**(contested)**');
      if (a.confidence) bits.push(`(confidence: ${a.confidence})`);
      out.push(`- ${bits.filter(Boolean).join(' ')}`);
    }
    out.push('');
  }

  if (doc.notes) {
    out.push('## Notes');
    out.push('');
    out.push(doc.notes);
    out.push('');
  }

  return out.join('\n');
}

// ── HTML ──────────────────────────────────────────────────────────────────────

/**
 * Renders the documentation as a printable HTML document.
 *
 * This is the "model documentation report" the August 2026 review asked
 * for as FN-22 — a per-variable listing enriched with evidence backing,
 * in a form that can be put in front of someone who did not build the
 * model.
 */
export function modelDocumentationHtml(doc) {
  if (!doc) return '';
  const pct = doc.coverage.total > 0
    ? Math.round((doc.coverage.backed / doc.coverage.total) * 100)
    : 0;

  const backingCell = (backing) => {
    if (!backing.length) return '<em>none recorded</em>';
    return backing.map(b => {
      const label = b.recordType === 'evidence' ? 'Evidence' : 'Assumption';
      return `<strong>${label}:</strong> ${esc(b.detail)}`;
    }).join('<br>');
  };

  const variableSections = [];
  let currentKind = null;
  for (const v of doc.variables) {
    if (v.kind !== currentKind) {
      currentKind = v.kind;
      variableSections.push(`<h3>${esc(KIND_LABEL[currentKind])}s</h3>`);
    }
    const rows = [];
    if (v.equation) rows.push([v.kind === 'stock' ? 'Initial' : v.kind === 'constant' ? 'Value' : 'Equation', `<code>${esc(v.equation)}</code>`]);
    if (v.units) rows.push(['Units', esc(v.units)]);
    if (v.min !== undefined && v.min !== null) rows.push(['Minimum', esc(v.min)]);
    if (v.max !== undefined && v.max !== null) rows.push(['Maximum', esc(v.max)]);
    if (v.inflows.length) rows.push(['Inflows', esc(v.inflows.join(', '))]);
    if (v.outflows.length) rows.push(['Outflows', esc(v.outflows.join(', '))]);
    if (v.subModel) rows.push(['Sub-model', esc(v.subModel)]);

    variableSections.push(`
      <div class="var">
        <h4>${esc(v.name)}</h4>
        ${v.description ? `<p class="desc">${esc(v.description)}</p>` : ''}
        ${rows.length ? `<table class="meta">${rows.map(([k, val]) => `<tr><th>${esc(k)}</th><td>${val}</td></tr>`).join('')}</table>` : ''}
        <div class="backing"><strong>Backing:</strong> ${backingCell(v.backing)}</div>
      </div>`);
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${esc(doc.name)} — Model Documentation</title>
<style>
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #222; margin: 0; }
  .page { max-width: 800px; margin: 0 auto; padding: 40px; }
  h1 { color: #1A252F; margin-bottom: 4px; }
  h2 { color: #2C3E50; border-bottom: 2px solid #E8E8E8; padding-bottom: 8px; margin-top: 32px; }
  h3 { color: #2C3E50; margin-top: 24px; }
  h4 { margin: 0 0 4px; font-size: 15px; }
  .sub { color: #777; font-size: 13px; font-style: italic; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 13px; }
  th { background: #F5F6FA; text-align: left; padding: 8px; border: 1px solid #ddd; }
  td { padding: 8px; border: 1px solid #ddd; vertical-align: top; }
  .var { border: 1px solid #E4E4E4; border-radius: 6px; padding: 12px 14px; margin: 10px 0; page-break-inside: avoid; }
  .var .desc { margin: 4px 0 8px; font-size: 13px; }
  .var table.meta { margin: 6px 0; }
  .var table.meta th { width: 130px; }
  .backing { font-size: 12px; color: #444; margin-top: 6px; }
  code { background: #F5F6FA; padding: 1px 5px; border-radius: 3px; font-size: 12px; }
  .cover { text-align: center; padding: 40px 0 24px; }
  @media print { .page { padding: 16px; } h2 { page-break-after: avoid; } }
</style>
</head>
<body>
<div class="page">

<div class="cover">
  <h1>${esc(doc.name)}</h1>
  <p style="font-size:18px;color:#555;margin:4px 0;">Model Documentation</p>
  ${doc.description ? `<p>${esc(doc.description)}</p>` : ''}
  <p class="sub">Generated ${esc(new Date(doc.generatedAt).toLocaleString('en-GB'))} · ${doc.coverage.backed} of ${doc.coverage.total} elements backed (${pct}%)</p>
</div>

<h2>1. Summary</h2>
<table>
  <tr><th>Stocks</th><td>${doc.counts.stocks}</td><th>Flows</th><td>${doc.counts.flows}</td></tr>
  <tr><th>Auxiliaries</th><td>${doc.counts.auxiliaries}</td><th>Constants</th><td>${doc.counts.constants}</td></tr>
  <tr><th>Causal links</th><td>${doc.counts.causalLinks}</td><th>Goals</th><td>${doc.counts.goals}</td></tr>
  <tr><th>Evidence records</th><td>${doc.counts.evidence}</td><th>Assumptions</th><td>${doc.counts.assumptions}</td></tr>
  <tr><th>Sub-models</th><td>${doc.counts.subModels}</td><th>Elements backed</th><td>${doc.coverage.backed} of ${doc.coverage.total} (${pct}%)</td></tr>
</table>

${doc.subModels.length > 0 ? `<h2>2. Sub-models</h2><table><tr><th>Sub-model</th><th>Members</th></tr>${doc.subModels.map(sm => `<tr><td>${esc(sm.name)}</td><td>${sm.members.length ? esc(sm.members.join(', ')) : '<em>no members</em>'}</td></tr>`).join('')}</table>` : ''}

<h2>${doc.subModels.length > 0 ? 3 : 2}. Variables</h2>
${variableSections.join('')}

${doc.causalLinks.length > 0 ? `<h2>${doc.subModels.length > 0 ? 4 : 3}. Causal links</h2><table><tr><th>From</th><th>To</th><th>Polarity</th><th>Backing</th></tr>${doc.causalLinks.map(l => `<tr><td>${esc(l.from)}</td><td>${esc(l.to)}</td><td>${esc(l.polarity)}</td><td>${backingCell(l.backing)}</td></tr>`).join('')}</table>` : ''}

${doc.goals.length > 0 ? `<h2>Goals</h2><table><tr><th>Goal</th><th>Variable</th><th>Metric</th><th>Target</th></tr>${doc.goals.map(g => `<tr><td>${esc(g.label)}</td><td>${esc(g.variable)}</td><td>${esc(g.metric)}</td><td>${esc(g.operator)} ${esc(g.target)}</td></tr>`).join('')}</table>` : ''}

${doc.evidence.length > 0 ? `<h2>Evidence</h2><table><tr><th>Type</th><th>Description</th><th>Source</th><th>Captured</th></tr>${doc.evidence.map(e => `<tr><td>${esc(e.type)}</td><td>${esc(e.description)}</td><td>${esc(e.source)}</td><td>${esc(e.dateCaptured)}</td></tr>`).join('')}</table>` : ''}

${doc.assumptions.length > 0 ? `<h2>Assumptions</h2><table><tr><th>Assumption</th><th>Status</th><th>Confidence</th></tr>${doc.assumptions.map(a => `<tr><td>${esc(a.text)}</td><td>${a.contested ? 'Contested' : '—'}</td><td>${esc(a.confidence)}</td></tr>`).join('')}</table>` : ''}

${doc.notes ? `<h2>Notes</h2><p>${esc(doc.notes)}</p>` : ''}

</div>
</body>
</html>`;
}
