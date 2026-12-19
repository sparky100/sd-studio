// 5B: turn the AI's experiment proposals (names + numbers) into a payload the
// Sensitivity / Scenario panels can actually run at a given model. Pure — no
// React, no LLM, no DOM. The AI decides what to probe and why; this decides
// whether a proposal is runnable here and resolves its names to ids, dropping
// anything that names a variable the model doesn't have (names can drift, and
// a proposal for a deleted constant would otherwise silently do nothing).

const MAX_PROPOSALS = 3;

function lower(s) {
  return typeof s === 'string' ? s.trim().toLowerCase() : '';
}

// First variable of the requested kinds whose name matches `name`
// (case-insensitive, trimmed). Returns the variable object or null.
function findByName(list, name) {
  const want = lower(name);
  if (!want) return null;
  return (list || []).find(v => lower(v.name) === want) || null;
}

function constantOrStock(model, name) {
  return findByName(model.constants, name) || findByName(model.stocks, name);
}

function anyVariable(model, name) {
  return findByName(model.constants, name)
    || findByName(model.stocks, name)
    || findByName(model.flows, name)
    || findByName(model.auxiliaries, name);
}

function finiteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

// The range the model's author gave a constant (its slider min and max) is the
// range worth probing, and a switch only has two positions. A proposal outside
// either is pulled back inside rather than run as written: 150% of a fraction
// or 0.5 on an on/off switch is not an experiment the model can mean.
function limitsOf(v) {
  if (v?.isBoolean) return { lo: 0, hi: 1, binary: true };
  const lo = finiteNumber(Number(v?.min)) && v?.min !== '' && v?.min !== null && v?.min !== undefined ? Number(v.min) : null;
  const hi = finiteNumber(Number(v?.max)) && v?.max !== '' && v?.max !== null && v?.max !== undefined ? Number(v.max) : null;
  // A stock that cannot be negative has a floor of zero.
  return { lo: lo ?? (v?.nonNegative ? 0 : null), hi };
}
function within(value, { lo, hi, binary }) {
  if (binary) return value >= 0.5 ? 1 : 0;
  let out = value;
  if (lo !== null && out < lo) out = lo;
  if (hi !== null && out > hi) out = hi;
  return out;
}

// Resolves one AI proposal against the model. Returns a runnable object or
// null (with a reason) — never throws on malformed input.
function resolveOne(model, p) {
  if (!p || typeof p !== 'object') return { ok: false, reason: 'not an object' };
  const title = typeof p.title === 'string' ? p.title.trim() : '';
  const why = typeof p.why === 'string' ? p.why.trim() : '';

  if (p.kind === 'sensitivity') {
    const param = constantOrStock(model, p.parameter);
    if (!param) return { ok: false, reason: `unknown parameter "${p.parameter}"` };
    const output = anyVariable(model, p.output);
    if (!output) return { ok: false, reason: `unknown output "${p.output}"` };
    let min = p.min;
    let max = p.max;
    if (!finiteNumber(min) || !finiteNumber(max) || min === max) {
      // Fall back to ±50% of the parameter's current value, the same default
      // SensitivityPanel.jsx seeds its own min/max with.
      const base = finiteNumber(param.value) ? param.value : (param.initialEquation != null && Number.isFinite(Number(param.initialEquation)) ? Number(param.initialEquation) : 1);
      min = Math.round(base * 0.5 * 1000) / 1000;
      max = Math.round(base * 1.5 * 1000) / 1000;
      // A parameter at zero gives a sweep from 0 to 0, which tells nothing.
      if (min === max) { min = 0; max = 1; }
    }
    if (min > max) { const t = min; min = max; max = t; }
    const limits = limitsOf(param);
    min = within(min, limits);
    max = within(max, limits);
    if (min === max) {
      // Everything proposed fell outside the allowed range: sweep the range itself.
      if (limits.lo !== null && limits.hi !== null && limits.lo < limits.hi) { min = limits.lo; max = limits.hi; }
      else return { ok: false, reason: `"${param.name}" has no room to vary within its allowed range` };
    }
    return { ok: true, kind: 'sensitivity', title, why, parameterId: param.id, parameterName: param.name, outputId: output.id, outputName: output.name, min, max };
  }

  if (p.kind === 'scenario') {
    const rawOverrides = Array.isArray(p.overrides) ? p.overrides : [];
    const overrides = [];
    for (const o of rawOverrides) {
      const v = constantOrStock(model, o?.variable);
      if (v && finiteNumber(o.value)) overrides.push({ id: v.id, name: v.name, value: within(o.value, limitsOf(v)) });
    }
    if (overrides.length === 0) return { ok: false, reason: 'no usable overrides' };
    const description = typeof p.description === 'string' ? p.description.trim() : '';
    const name = title || 'Scenario';
    return { ok: true, kind: 'scenario', title, why, name, description, overrides, overridesById: Object.fromEntries(overrides.map(o => [o.id, o.value])) };
  }

  return { ok: false, reason: `unknown kind "${p.kind}"` };
}

// proposals: the raw array from parseExperimentProposals(). Returns
// { runnable: [...], dropped: [{ proposal, reason }] } — dropped entries are
// kept (with a reason) so the UI can still show the AI's suggestion greyed
// out rather than making it vanish without explanation.
export function resolveExperiments(model, proposals) {
  const list = Array.isArray(proposals) ? proposals : [];
  const runnable = [];
  const dropped = [];
  for (const p of list.slice(0, MAX_PROPOSALS)) {
    const r = resolveOne(model, p);
    if (r.ok) runnable.push(r);
    else dropped.push({ proposal: p, reason: r.reason });
  }
  return { runnable, dropped };
}
