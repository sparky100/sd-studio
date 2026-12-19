// Design review: the facts an AI (or a person) needs to judge whether a model's
// DESIGN is sound — boundary, reference mode and structure — as one short,
// ranked list of findings with stable ids, plus an honest "not checked" list.
//
// Deterministic and pure. It reuses what the app already knows (the assessor's
// findings, the feedback structure from analyseApproach) and adds only the few
// design facts nothing else states. The plain-English write-up
// (src/llm/designReviewNarration.js) may only word and cite these ids.
//
// Areas, in the order a reviewer reads them:
//   boundary   what is inside the model, what is fed in from outside
//   reference  is there a pattern of behaviour the model must reproduce
//   structure  stocks, flows and the feedback that connects them
//   quality    the assessor's own findings (runnability, numerics, evidence)

import { analyseApproach } from './approachAnalysis.js';

export const DESIGN_AREAS = ['boundary', 'reference', 'structure', 'quality'];
const SEVERITY_RANK = { problem: 0, attention: 1, note: 2 };
const MAX_FINDINGS = 8;
const CLOCK_NAME = /^(calendar[_ ]?)?(year|years|time|date|month|day|clock)$/i;

// Within one severity, findings that every model gets until it is annotated
// rank last, so they do not crowd out what is specific to this model.
const BOILERPLATE = /^(boundary:no-notes|boundary:no-goals|reference:none)$/;

function finding(id, area, severity, message, variables = []) {
  return { id, area, severity, message, variables };
}

function listNames(names, max = 4) {
  const shown = names.slice(0, max).map(n => `'${n}'`);
  const rest = names.length - shown.length;
  return shown.join(', ') + (rest > 0 ? ` and ${rest} more` : '');
}

/**
 * designReviewFacts(model, { assessment?, result? }) →
 *   { findings, notChecked, facts }
 *
 * `assessment` is an assessModel() result (its attention/problem findings are
 * included under "quality"); `result` is a finished run, used only to let the
 * feedback analysis look at behaviour.
 */
export function designReviewFacts(model, { assessment = null, result = null, limit = MAX_FINDINGS } = {}) {
  const m = model || {};
  const stocks = m.stocks || [];
  const flows = m.flows || [];
  const out = [];
  const notChecked = [];

  if (stocks.length === 0 && flows.length === 0) {
    return {
      findings: [finding('structure:empty', 'structure', 'note', 'The model has no stocks or flows yet, so there is no structure to review.')],
      notChecked: ['Everything: there is nothing to review yet.'],
      facts: { stocks: 0, flows: 0, referenceModes: 0, loops: 0 },
    };
  }

  // ── Structure ─────────────────────────────────────────────────────────────
  const approach = analyseApproach(m, result);
  const s = approach.structure;
  const feedbackGroups = s.groups.filter(g => g.kind !== 'simple');

  const touched = new Set();
  for (const f of flows) { if (f.sourceStockId) touched.add(f.sourceStockId); if (f.destStockId) touched.add(f.destStockId); }
  const frozen = stocks.filter(st => !touched.has(st.id));
  if (frozen.length > 0) {
    out.push(finding('structure:stocks-without-flows', 'structure', 'attention',
      `${listNames(frozen.map(x => x.name))} ${frozen.length === 1 ? 'has' : 'have'} no flow in or out, so ${frozen.length === 1 ? 'it' : 'they'} can never change. A stock that cannot move is usually a missing inflow or outflow.`,
      frozen.map(x => x.id)));
  }
  const loose = flows.filter(f => !f.sourceStockId && !f.destStockId);
  if (loose.length > 0) {
    out.push(finding('structure:flows-without-stocks', 'structure', 'attention',
      `${listNames(loose.map(x => x.name))} ${loose.length === 1 ? 'is' : 'are'} not connected to any stock, so ${loose.length === 1 ? 'it changes' : 'they change'} nothing.`,
      loose.map(x => x.id)));
  }

  if (s.groups.length === 0) {
    out.push(finding('structure:no-feedback', 'structure', 'attention',
      'No variable feeds back on itself: every result is worked out from the inputs and the stocks\' running totals. If the question is about why behaviour unfolds as it does, nothing in the model responds to its own state.'));
  } else if (feedbackGroups.length === 0) {
    out.push(finding('structure:simple-feedback-only', 'structure', 'note',
      'The only feedback is simple compounding or draining of single stocks. Behaviour over time will be smooth growth or decay, with no interplay between loops.'));
  }
  // No "no delay in any loop" finding: whether a lag is missing depends on
  // the system, stocks themselves lag, and the finding was wrong or beside the
  // point on every real model it was run against.

  // ── Boundary ──────────────────────────────────────────────────────────────
  // A clock (calendar_year, time) is not a boundary choice worth a finding.
  const drivers = s.timeDrivers.filter(n => !CLOCK_NAME.test(n));
  if (drivers.length > 0) {
    const one = drivers.length === 1;
    out.push(finding('boundary:set-path-inputs', 'boundary', s.groups.length === 0 ? 'attention' : 'note',
      `${listNames(drivers, 6)} ${one ? 'follows' : 'follow'} a set path over time and ${one ? 'feeds' : 'feed'} a stock without responding to the model. That is a boundary choice: it is right for a true outside driver, and a missing feedback if it should react to what the model produces.`));
  }
  const notes = String(m.notes || '').trim();
  if (!notes) {
    out.push(finding('boundary:no-notes', 'boundary', 'note',
      'There are no overview notes, so the question the model answers and where its boundary sits are not written down anywhere a reader will find them.'));
  }
  if ((m.goals || []).length === 0) {
    out.push(finding('boundary:no-goals', 'boundary', 'note',
      'No goals are set, so nothing in the model says which results matter or what a good outcome looks like.'));
  }
  notChecked.push('Whether the boundary is right for the question: the app cannot know the question, only what is fed in and what is written down.');

  // ── Reference mode ────────────────────────────────────────────────────────
  const refs = m.referenceModes || [];
  if (refs.length === 0) {
    out.push(finding('reference:none', 'reference', 'attention',
      'No reference mode is recorded, so a run cannot be judged against a stated pattern of behaviour (growth, decline, oscillation, overshoot).'));
  } else {
    const untied = refs.filter(r => !r.variableId);
    if (untied.length > 0) {
      out.push(finding('reference:not-linked', 'reference', 'attention',
        `${untied.length} reference mode${untied.length === 1 ? ' is' : 's are'} not linked to a variable, so ${untied.length === 1 ? 'it' : 'they'} cannot be compared with a run.`));
    }
    const sketched = refs.filter(r => r.variableId && !(r.sketchData || []).length && !String(r.trendSketch || '').trim());
    if (sketched.length > 0) {
      out.push(finding('reference:no-shape', 'reference', 'note',
        `${sketched.length} reference mode${sketched.length === 1 ? ' has' : 's have'} neither data points nor a described shape.`));
    }
  }
  notChecked.push('Whether the model\'s behaviour actually matches the reference mode: only a fit to attached data is measured.');

  // ── Quality (the assessor's own findings, by id) ──────────────────────────
  const qualityFindings = (assessment?.findings || []).filter(f => f.severity !== 'advisory');
  const coverage = qualityFindings.find(f => f.id === 'substantiated:coverage');
  for (const f of qualityFindings) {
    let message = f.message;
    let skip = false;
    if (f.id === 'substantiated:evidence-warnings') {
      // Broken references are a model error, not weak evidence.
      if (/does not match any/.test(message)) message = `${message} Broken references like this are a model error, not weak evidence.`;
      // Coverage already says the evidence is thin: one finding, not two.
      if (coverage) skip = true;
    }
    if (f.id === 'substantiated:coverage') {
      const w = qualityFindings.find(x => x.id === 'substantiated:evidence-warnings');
      const n = w ? (w.detail?.warningCount ?? parseInt(w.message, 10)) : 0;
      if (n > 0) message = `${message} It also has ${n} evidence warning${n === 1 ? '' : 's'}.`;
    }
    if (!skip) out.push(finding(f.id, 'quality', f.severity === 'problem' ? 'problem' : 'attention', message, f.variables || []));
  }
  if (!assessment) notChecked.push('Runnability, numerics and evidence: the assessor was not run alongside this review.');
  else if (!result) notChecked.push('Behaviour over time: the model was not run.');

  notChecked.push('Whether the right variables are in the model, and whether any important feedback is missing: that needs judgment about the real system.');

  const areaRank = a => DESIGN_AREAS.indexOf(a);
  const ranked = out
    .map((f, i) => ({ f, i }))
    .sort((a, b) => (SEVERITY_RANK[a.f.severity] - SEVERITY_RANK[b.f.severity]) || (BOILERPLATE.test(a.f.id) - BOILERPLATE.test(b.f.id)) || (areaRank(a.f.area) - areaRank(b.f.area)) || (a.i - b.i))
    .map(x => x.f);

  return {
    findings: ranked.slice(0, limit),
    notChecked,
    facts: {
      stocks: stocks.length, flows: flows.length, referenceModes: refs.length,
      loops: feedbackGroups.length, approach: approach.verdict,
      omitted: Math.max(0, ranked.length - limit),
    },
  };
}
