// 5A: deterministic anomaly detection for a completed run — the two things
// that most often mean "this run is wrong, not just different": a stock that
// goes negative (physically impossible for a real quantity: inventory,
// population, money), and a goal the modeller set that the run missed. Both
// are computed from the SAME data the app's own panels use (result.timeSeries
// and evaluateGoals), so an AI asked to "explain this one" is grounded in the
// exact numbers on screen, not a re-derivation. Pure — no React/DOM/Supabase,
// same contract as analysisGrounding.js.

import { evaluateGoals } from '../engine/goalsEvaluation.js';
import { detectLoops } from '../engine/loops.js';
import { loopDisplayName } from '../engine/loopDominanceSummary.js';
import { formatNumber, timeLabel, describeSeries } from './resultsDigest.js';

const MAX_ANOMALIES = 20;

function variableIndex(model) {
  const byId = new Map();
  for (const v of [...(model?.stocks || []), ...(model?.flows || []), ...(model?.auxiliaries || []), ...(model?.constants || [])]) {
    byId.set(v.id, v);
  }
  return byId;
}

function elementValue(row, element) {
  return row && typeof row === 'object' ? Number(row[element]) : NaN;
}

// Values of one series (scalar, or one element of a subscripted one) as plain
// numbers, non-finite entries dropped to NaN so callers can filter.
function numberSeries(series, element) {
  if (!Array.isArray(series)) return [];
  return series.map(v => (element == null ? Number(v) : elementValue(v, element)));
}

// findAnomalies(model, result) → an array of { id, kind, title, detail, ... }.
// Negative stocks first (a number that cannot be negative reading below zero),
// then missed goals. Order within each kind follows the model's own order, so
// the list is stable run to run.
export function findAnomalies(model, result) {
  if (!model || !result?.timeSeries) return [];
  const out = [];
  const timeUnit = model.experimentDefaults?.timeUnit;
  const axis = result.timeAxis || [];
  const at = i => timeLabel(axis[i] ?? i, timeUnit);

  for (const stock of model.stocks || []) {
    const series = result.timeSeries[stock.id];
    if (!Array.isArray(series) || series.length === 0) continue;
    const isObj = typeof series[0] === 'object' && series[0] !== null;
    const elements = isObj ? Object.keys(series[0]) : [null];
    for (const element of elements) {
      const nums = numberSeries(series, element);
      let firstIdx = -1;
      let min = Infinity;
      let minIdx = -1;
      for (let i = 0; i < nums.length; i++) {
        const v = nums[i];
        if (!Number.isFinite(v)) continue;
        if (v < 0 && firstIdx < 0) firstIdx = i;
        if (v < min) { min = v; minIdx = i; }
      }
      if (firstIdx < 0) continue;
      const label = `${stock.name}${element ? `[${element}]` : ''}`;
      const units = stock.units ? ` ${stock.units}` : '';
      out.push({
        id: `negative:${stock.id}${element ? `:${element}` : ''}`,
        kind: 'negative-stock',
        variableId: stock.id,
        variableName: stock.name,
        element: element || null,
        units: stock.units || '',
        firstAt: axis[firstIdx] ?? firstIdx,
        min,
        minAt: axis[minIdx] ?? minIdx,
        endValue: nums.at(-1),
        nonNegative: !!stock.nonNegative,
        title: `${label} went negative`,
        detail: `first below zero at ${at(firstIdx)}, lowest ${formatNumber(min)}${units} at ${at(minIdx)}`,
      });
    }
  }

  const byId = variableIndex(model);
  for (const g of evaluateGoals(model.goals || [], result, model)) {
    if (!g.evaluated || g.pass) continue;
    const target = Number(g.target);
    let detail;
    if (g.violatedAt != null) {
      detail = `the condition first broke at ${timeLabel(g.violatedAt, timeUnit)}${g.violatedElement ? ` in ${g.violatedElement}` : ''}`;
    } else if (typeof g.actual === 'number') {
      const units = byId.get(g.variableId)?.units ? ` ${byId.get(g.variableId).units}` : '';
      detail = `${g.metric} was ${formatNumber(g.actual)}${units}, but the target is ${g.operator} ${formatNumber(target)}`;
    } else {
      detail = 'the goal could not be evaluated against this run';
    }
    out.push({
      id: `goal:${g.id}`,
      kind: 'goal',
      goalId: g.id,
      variableId: g.variableId,
      metric: g.metric,
      operator: g.operator,
      target,
      actual: typeof g.actual === 'number' ? g.actual : null,
      violatedAt: g.violatedAt ?? null,
      violatedElement: g.violatedElement ?? null,
      title: `Goal missed: ${g.label || `${g.metric} ${g.operator} ${g.target}`}`,
      detail,
    });
  }

  return out.slice(0, MAX_ANOMALIES);
}

function aroundEvent(nums, axis, idx, timeUnit) {
  if (idx == null || idx < 0 || idx >= nums.length) return null;
  const pick = i => (i >= 0 && i < nums.length && Number.isFinite(nums[i]) ? { at: timeLabel(axis[i] ?? i, timeUnit), value: nums[i] } : null);
  return {
    at: timeLabel(axis[idx] ?? idx, timeUnit),
    value: Number.isFinite(nums[idx]) ? nums[idx] : null,
    justBefore: pick(idx - 1),
  };
}

// explainAnomaly(model, result, anomaly) → the deterministic context an AI
// needs to say WHY this happened and what to change: for a negative stock,
// the stock itself, its inflows/outflows with their values at the moment it
// went negative, and the feedback loops it sits on; for a missed goal, the
// goal, the variable's behaviour over the run, and the loops it's on.
export function explainAnomaly(model, result, anomaly) {
  const byId = variableIndex(model);
  const timeUnit = model.experimentDefaults?.timeUnit;
  const axis = result?.timeAxis || [];
  const loops = detectLoops(model || {});

  if (anomaly.kind === 'negative-stock') {
    const stock = (model.stocks || []).find(s => s.id === anomaly.variableId);
    const onLoops = [...loops.reinforcing, ...loops.balancing]
      .filter(l => Array.isArray(l.nodeIds) && l.nodeIds.includes(anomaly.variableId))
      .map(l => ({ id: l.id, name: loopDisplayName(l, model.loopNames), type: l.type === 'R' ? 'reinforcing' : 'balancing', members: l.nodeIds.map(id => byId.get(id)?.name || id) }));
    const flowsFor = (dir) => (model.flows || [])
      .filter(f => (dir === 'in' ? f.destStockId === anomaly.variableId : f.sourceStockId === anomaly.variableId))
      .map(f => {
        const nums = numberSeries(result.timeSeries[f.id], anomaly.element);
        const idx = axis.findIndex(t => t === anomaly.firstAt);
        return { id: f.id, name: f.name, equation: f.equation || '', biflow: !!f.biflow, ...aroundEvent(nums, axis, idx >= 0 ? idx : null, timeUnit) };
      });
    return {
      kind: 'negative-stock',
      stock: { id: stock?.id, name: stock?.name, units: stock?.units || '', initialEquation: stock?.initialEquation ?? stock?.initialValue ?? null, nonNegative: !!stock?.nonNegative, description: stock?.description || '' },
      firstBelowZero: timeLabel(anomaly.firstAt, timeUnit),
      lowest: { value: anomaly.min, at: timeLabel(anomaly.minAt, timeUnit) },
      valueAtEnd: anomaly.endValue,
      inflows: flowsFor('in'),
      outflows: flowsFor('out'),
      loops: onLoops,
    };
  }

  if (anomaly.kind === 'goal') {
    const v = byId.get(anomaly.variableId);
    const series = result?.timeSeries?.[anomaly.variableId];
    const element = anomaly.violatedElement || null;
    const nums = series ? numberSeries(series, element) : [];
    const label = `${v?.name || anomaly.variableId}${element ? `[${element}]` : ''}${v?.units ? ` (${v.units})` : ''}`;
    const idx = anomaly.violatedAt != null ? axis.findIndex(t => t === anomaly.violatedAt) : nums.length - 1;
    const onLoops = [...loops.reinforcing, ...loops.balancing]
      .filter(l => Array.isArray(l.nodeIds) && l.nodeIds.includes(anomaly.variableId))
      .map(l => ({ id: l.id, name: loopDisplayName(l, model.loopNames), type: l.type === 'R' ? 'reinforcing' : 'balancing', members: l.nodeIds.map(id => byId.get(id)?.name || id) }));
    return {
      kind: 'goal',
      goal: { label: anomaly.title.replace(/^Goal missed: /, ''), metric: anomaly.metric, operator: anomaly.operator, target: anomaly.target },
      variable: v ? { id: v.id, name: v.name, units: v.units || '', equation: v.equation || v.initialEquation || '' } : { id: anomaly.variableId },
      actual: anomaly.actual,
      brokeAt: anomaly.violatedAt != null ? timeLabel(anomaly.violatedAt, timeUnit) : null,
      aroundBreak: aroundEvent(nums, axis, idx, timeUnit),
      behaviourOverRun: nums.some(Number.isFinite) ? describeSeries(label, nums.filter(Number.isFinite), axis, timeUnit) : null,
      loops: onLoops,
    };
  }

  return { kind: anomaly.kind };
}
