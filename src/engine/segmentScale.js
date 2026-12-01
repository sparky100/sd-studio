// Segment scale: what a subscripted model costs to run and analyse, in the
// numbers a modeller can act on. Pure, no React, no run of its own.
//
// A segment model is not one model: every element of every subscripted
// variable is its own variable, and loop dominance scores each element's
// copy of each loop. That is the price of the per-segment detail, and it is
// invisible in the canvas. This module makes it visible before a run and
// explains the ceiling when one is reached.
//
// It does NOT measure wall-clock time: a timing is only meaningful when the
// app actually runs the model, so callers pass their own measurement in
// (`timings`) rather than this module silently running a model twice.

import { getSubscripts, elementsOfSubscripts } from './subscriptUtils.js';
import { isSubscriptedModel } from './subscriptFlatten.js';
import { structuralLoopLimit } from './loopDominance.js';

// Above this many element variables the model is still runnable, but the
// per-element list (sliders, scenarios, dominance) stops being something a
// person can scan; the UI offers the compact uniform row instead.
export const MANY_ELEMENTS = 200;
// The quick loop analysis lists up to 10,000 loops. Past a few hundred the
// ranked list is already a search problem, not a reading list.
export const MANY_LOOPS = 500;
// One range with this many elements is where a single control (a slider, a
// picker) stops being usable without grouping or search.
export const MANY_IN_ONE_ARRAY = 50;

function variableName(v) {
  return v?.name || v?.id || 'a variable';
}

// analyseSegmentScale(model, { dominance, preflight, timings }) → {
//   subscripted, variables, elementCount, largestArray, largestName,
//   ranges, loops, quickLimit, warnings, warning, timings
// }
//
// `dominance` is a computeLoopDominance result when the caller already has
// one: its totalLoops/tooComplex are the truth for this run. Without one,
// nothing expensive is computed unless `preflight: true`, which runs the
// structural loop check (still no simulation).
export function analyseSegmentScale(model, { dominance = null, preflight = false, timings = null } = {}) {
  const all = [...(model?.stocks || []), ...(model?.flows || []), ...(model?.auxiliaries || []), ...(model?.constants || [])];
  const rangeById = Object.fromEntries((model?.subscriptRanges || []).map(r => [r.id, r]));
  const ranges = new Set();

  let variables = 0;
  let elementCount = 0;
  let largestArray = 0;
  let largestName = null;

  for (const v of all) {
    const subs = getSubscripts(v);
    if (subs.length === 0) continue;
    const n = elementsOfSubscripts(subs, rangeById).length;
    if (n === 0) continue; // ranges deleted/empty: not addressable, and not a scale cost
    variables += 1;
    elementCount += n;
    for (const id of subs) ranges.add(id);
    if (n > largestArray) {
      largestArray = n;
      largestName = variableName(v);
    }
  }

  if (!isSubscriptedModel(model) || variables === 0) {
    return {
      subscripted: false,
      variables: 0,
      elementCount: 0,
      largestArray: 0,
      largestName: null,
      ranges: 0,
      loops: null,
      quickLimit: null,
      warnings: [],
      warning: null,
      timings: timings || null,
    };
  }

  const quickLimit = dominance?.tooComplex || (preflight ? structuralLoopLimit(model) : null);
  const loops = dominance?.totalLoops ?? quickLimit?.loopsFound ?? null;
  const warnings = [];

  if (quickLimit) {
    warnings.push(
      quickLimit.reason === 'too-many-loops'
        ? `The quick loop analysis stopped at ${quickLimit.loopsFound.toLocaleString('en-GB')} ${quickLimit.perElement ? 'element copies of its loops' : 'loops'} — too many to rank. A full loop analysis can still search this model.`
        : `${quickLimit.unscored.toLocaleString('en-GB')} of ${quickLimit.loopsFound.toLocaleString('en-GB')} loops pass through a delay, INITIAL or random function, so the quick loop analysis cannot rank them. A full loop analysis can.`,
    );
  }
  if (dominance?.enumerationTruncated && !quickLimit) {
    warnings.push('The loop search hit its cap, so the listed loops are only part of this model.');
  }
  if (loops != null && loops > MANY_LOOPS) {
    warnings.push(`${loops.toLocaleString('en-GB')} feedback loops are counted element by element. Use the loop search and “loops through” filter rather than reading the whole list.`);
  }
  if (elementCount > MANY_ELEMENTS) {
    warnings.push(`${elementCount.toLocaleString('en-GB')} element variables is a lot to show one by one; the Run settings and scenarios offer a single uniform value per parameter instead.`);
  }
  if (largestArray > MANY_IN_ONE_ARRAY) {
    warnings.push(`“${largestName}” has ${largestArray} elements. Its parameter list is grouped under one uniform control rather than one slider per element.`);
  }

  return {
    subscripted: true,
    variables,
    elementCount,
    largestArray,
    largestName,
    ranges: ranges.size,
    loops,
    quickLimit,
    warnings,
    warning: warnings[0] || null,
    timings: timings || null,
  };
}

// One short line for a heading, e.g. "2 subscripted variables · 4 elements ·
// 6 loops per element". Kept here so every surface words the same numbers
// the same way.
export function segmentScaleLine(scale) {
  if (!scale?.subscripted) return null;
  const parts = [
    `${scale.variables.toLocaleString('en-GB')} subscripted variable${scale.variables === 1 ? '' : 's'}`,
    `${scale.elementCount.toLocaleString('en-GB')} element${scale.elementCount === 1 ? '' : 's'}`,
  ];
  if (scale.loops != null) parts.push(`${scale.loops.toLocaleString('en-GB')} loop${scale.loops === 1 ? '' : 's'} counted element by element`);
  if (scale.timings?.quickDominanceMs != null) parts.push(`quick analysis ${scale.timings.quickDominanceMs.toLocaleString('en-GB')} ms`);
  return parts.join(' · ');
}
