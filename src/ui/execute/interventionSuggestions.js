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
  for (const control of controls) {
    const c = (model.constants || []).find(c => c.id === control.baseId);
    // Use engine-provided per-element override keys. Do not flatten mixed
    // large arrays into an apparent single current value or suggest stock-initial overrides.
    if (!c || control.uniform || !Number.isFinite(control.value) || covered.has(control.id)) continue;
    const references = readers.get(c.name) || [];
    if (references.length === 0) continue;
    const uses = references.filter(v => (model.flows || []).includes(v));
    const timing = /^(years?|months?|weeks?|days?|hours?)$/i.test((c.units || '').trim()) && control.value > 0 && uses.length > 0;
    const bounded = Number.isFinite(control.min) && Number.isFinite(control.max) && control.min < control.max;
    candidates.push({ priority: timing ? 0 : bounded || c.isBoolean ? 1 : 2, id: control.id, name: control.name, value: control.value, units: c.units || '',
      min: control.min, max: control.max, isBoolean: !!c.isBoolean, timing,
      category: timing ? 'Timing' : 'Settings',
      question: timing ? `What changes if ${control.name} is shorter or longer?` : `What changes when you adjust ${control.name}?`,
      reason: timing ? `This time-valued setting is used by ${uses.map(f => f.name).join(', ')}. Check its description before treating it as a delivery delay.` : `This parameter is used in the model’s equations. It is read by ${references.map(v => v.name).join(', ')}.`,
      description: control.description || '', outputs,
    });
  }
  return { existing, candidates: candidates.sort((a, b) => a.priority - b.priority).slice(0, 4), outputs };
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
