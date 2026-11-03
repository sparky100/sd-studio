// Suggestions describe controls already represented in the model. No AI calls,
// simulations, mutations or guessed alternative values.
import { listOverridableVariables } from '../../engine/applyOverrides.js';
import { parseEquation, getComputeDependencies } from '../../engine/equations.js';

export function interventionSuggestions(model, scenarios = []) {
  const variables = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])];
  const names = new Set([...variables, ...(model.tableFunctions || [])].map(v => v.name));
  const controls = listOverridableVariables(model);
  const byKey = new Map(controls.map(v => [v.id, v]));
  const validExisting = scenarios.filter(s => {
    const entries = Object.entries(s.overrides || {});
    return entries.length > 0 && entries.every(([key, value]) => byKey.has(key) && typeof value === 'number' && Number.isFinite(value));
  });
  const existing = validExisting.slice(0, 3);
  const covered = new Set(validExisting.flatMap(s => Object.keys(s.overrides)));
  const outputs = [...new Set(model.experimentDefaults?.outputVariables || [])]
    .map(id => variables.find(v => v.id === id)).filter(Boolean).slice(0, 3).map(v => v.name);
  const readers = new Map();
  for (const variable of [...(model.flows || []), ...(model.auxiliaries || [])]) {
    const parsed = parseEquation(variable.equation || '', names);
    if (!parsed.ok) continue;
    for (const name of getComputeDependencies(parsed.ast)) {
      if (!readers.has(name)) readers.set(name, []);
      readers.get(name).push(variable);
    }
  }
  const candidates = [];
  for (const c of model.constants || []) {
    const control = byKey.get(c.id);
    // Only explicit scalar controls; never propose changing stock initials or DT.
    if (!control || typeof c.value !== 'number' || !Number.isFinite(c.value) || covered.has(c.id)) continue;
    const references = readers.get(c.name) || [];
    if (references.length === 0) continue;
    const uses = references.filter(v => (model.flows || []).includes(v));
    const timing = /^(years?|months?|weeks?|days?|hours?)$/i.test((c.units || '').trim()) && c.value > 0 && uses.length > 0;
    const bounded = Number.isFinite(c.min) && Number.isFinite(c.max) && c.min < c.max && c.value >= c.min && c.value <= c.max;
    if (!timing && !bounded && !c.isBoolean) continue;
    candidates.push({ id: c.id, name: c.name, value: c.value, units: c.units || '',
      min: c.min, max: c.max, isBoolean: !!c.isBoolean, timing,
      category: timing ? 'Timing' : 'Settings',
      question: timing ? `What changes if ${c.name} is shorter or longer?` : `What changes when you adjust ${c.name}?`,
      reason: timing ? `This time-valued setting is used by ${uses.map(f => f.name).join(', ')}. Check its description before treating it as a delivery delay.` : `The modeller has provided an adjustable range or an explicit on/off control. It is read by ${references.map(v => v.name).join(', ')}.`,
      description: c.description || '', outputs,
    });
  }
  return { existing, candidates: candidates.slice(0, 4), outputs };
}

export function validExperimentValue(candidate, raw) {
  if (raw === '' || raw == null) return false;
  const value = Number(raw);
  return Number.isFinite(value) && value !== candidate.value
    && (!candidate.timing || value > 0)
    && (!candidate.isBoolean || value === 0 || value === 1)
    && (!Number.isFinite(candidate.min) || value >= candidate.min)
    && (!Number.isFinite(candidate.max) || value <= candidate.max);
}
