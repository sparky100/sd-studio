// The conclusion-flip test: does the thing this model is arguing move when the
// numbers nobody has evidence for move a little?
//
// It is the check that connects the two halves of "Substantiated". Coverage
// counts what is backed; this asks whether the unbacked numbers are the ones
// that decide the answer. A model can be 90% backed and still have its whole
// conclusion resting on one guessed constant, and nothing else in the app says
// so.
//
// Split deliberately into two pure parts, because running is the caller's job:
//
//   conclusionFlipCandidates  which constants to move, and by how much
//   conclusionFlipFindings    what changed, given the runs
//
// "Conclusion" means the direction and rough size of each output over the run —
// not a precise value. A 10% nudge that turns growth into decline is a fragile
// conclusion; one that moves the endpoint by 8% is not news.

import { applyOverrides } from './applyOverrides.js';
import { isNegligibleSwing } from './negligibleSwing.js';

const MAX_OUTPUTS = 4;

function outputIds(model) {
  const chosen = (model?.experimentDefaults?.outputVariables || [])
    .filter(id => (model?.stocks || []).some(s => s.id === id) || (model?.auxiliaries || []).some(a => a.id === id));
  if (chosen.length > 0) return chosen.slice(0, MAX_OUTPUTS);
  return (model?.stocks || []).slice(0, MAX_OUTPUTS).map(s => s.id);
}

function nameOf(model, id) {
  for (const list of [model?.stocks, model?.flows, model?.auxiliaries, model?.constants]) {
    const hit = (list || []).find(v => v.id === id);
    if (hit) return hit.name;
  }
  return id;
}

/**
 * The constants with nothing behind them, and the runs worth making: each one
 * moved by ±relative, capped. Returns [] when every constant is backed — there
 * is nothing to test, which is a good outcome, not a failure.
 */
export function conclusionFlipCandidates(model, { relative = 0.1, maxRuns = 8 } = {}) {
  const backed = new Set(
    (model?.backingLinks || [])
      .filter(b => b.targetType === 'variable')
      .map(b => b.targetId),
  );
  const unbacked = (model?.constants || []).filter(c => c
    && !backed.has(c.id)
    && Number.isFinite(Number(c.value))
    // A subscripted constant needs one value per element; a single scalar
    // override is skipped by applyOverrides, so it is not a candidate.
    && !(c.subscripts && c.subscripts.length > 0));
  const runs = [];
  for (const constant of unbacked) {
    for (const direction of [1, -1]) {
      if (runs.length >= maxRuns) return runs;
      const value = Number(constant.value) * (1 + direction * relative);
      const applied = applyOverrides(model, { [constant.id]: value });
      if (applied.skipped.length > 0) continue;
      runs.push({
        id: `flip:${constant.id}:${direction > 0 ? 'up' : 'down'}`,
        variableId: constant.id,
        name: constant.name,
        direction: direction > 0 ? 'up' : 'down',
        relative,
        overrides: { [constant.id]: value },
        model: applied.model,
      });
    }
  }
  return runs;
}

function seriesOf(result, id) {
  const raw = result?.timeSeries?.[id];
  if (!Array.isArray(raw) || raw.length < 2) return null;
  if (raw[0] && typeof raw[0] === 'object') {
    const element = Object.keys(raw[0])[0];
    return raw.map(row => Number(row?.[element]));
  }
  return raw.map(Number);
}

// Direction over the run, tolerant of noise: a change smaller than a tenth of
// the series' own range is "flat" rather than a rise or a fall.
function shapeOf(values) {
  if (!values || values.length < 2) return null;
  const finite = values.filter(Number.isFinite);
  if (finite.length < 2) return null;
  const start = finite[0];
  const end = finite[finite.length - 1];
  const range = Math.max(...finite) - Math.min(...finite);
  const change = end - start;
  const direction = isNegligibleSwing(Math.min(...finite), Math.max(...finite)) || Math.abs(change) <= range * 0.1 ? 'flat' : change > 0 ? 'rising' : 'falling';
  return { start, end, range, direction };
}

/**
 * findings for the runs made from conclusionFlipCandidates.
 *
 * A flip is a direction that reverses, or an endpoint that moves by more than
 * `tolerance` of the output's own range. Both are stated with the parameter
 * that caused it, so the finding reads as an argument rather than a number.
 */
export function conclusionFlipFindings(model, baseline, variants, { tolerance = 0.25 } = {}) {
  if (!baseline?.timeSeries || !Array.isArray(variants) || variants.length === 0) {
    return { checked: 0, outputs: [], findings: [] };
  }
  const findings = [];
  const outputs = outputIds(model).map(id => ({ id, name: nameOf(model, id), base: shapeOf(seriesOf(baseline, id)) }))
    .filter(o => o.base);

  for (const output of outputs) {
    for (const variant of variants) {
      const shape = shapeOf(seriesOf(variant.result, output.id));
      if (!shape) continue;
      const scale = Math.max(output.base.range, Math.abs(output.base.end), 1e-9);
      const moved = Math.abs(shape.end - output.base.end) / scale;
      const flipped = output.base.direction !== shape.direction
        && output.base.direction !== 'flat' && shape.direction !== 'flat';
      if (!flipped && moved <= tolerance) continue;
      findings.push({
        id: `substantiated:flip:${variant.variableId}:${output.id}`,
        dimension: 'substantiated',
        severity: 'attention',
        scope: { variableId: variant.variableId },
        message: flipped
          ? `${output.name} is ${output.base.direction === 'rising' ? 'rising' : 'falling'} in the model as it stands, but ${shape.direction} when ${variant.name} moves ${variant.direction === 'up' ? 'up' : 'down'} ${Math.round(variant.relative * 100)}% — the conclusion rests on a number with nothing behind it.`
          : `${output.name} ends ${Math.round(moved * 100)}% away when ${variant.name} moves ${variant.direction === 'up' ? 'up' : 'down'} ${Math.round(variant.relative * 100)}%.`,
        variables: [variant.variableId, output.id],
        detail: {
          parameter: variant.name,
          parameterId: variant.variableId,
          direction: variant.direction,
          relative: variant.relative,
          output: output.name,
          outputId: output.id,
          baselineEnd: output.base.end,
          variantEnd: shape.end,
          moved,
          flipped,
        },
      });
    }
  }
  return { checked: variants.length, outputs: outputs.map(o => o.name), findings };
}
