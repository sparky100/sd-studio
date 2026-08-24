// 3G (FN-06): which auxiliaries can participate in stock INITIAL values.
//
// The initial-condition system used to be constants-only: the integrator's
// initial scope held TIME/DATE, constants, and table functions (for
// LOOKUP), so `Stock = desired_level` — the routine supply-line /
// equilibrium-initialisation idiom — could not be expressed, and the
// CR-03 validator check blocked every auxiliary reference outright as its
// stopgap. This module is the single source of truth for the relaxation,
// used by BOTH the integrator (which auxiliaries to evaluate in the
// initial-time pass) and the validator (which references to allow), so
// the two can never drift apart.
//
// An auxiliary is "initial-evaluable" iff:
//   - it parses, is scalar (subscripted auxiliaries stay out of scope —
//     the per-element initial machinery is ADR-004 territory), and
//   - contains no delay/INITIAL/stochastic call (all of those need the
//     run's own state machinery, which doesn't exist at initial time), and
//   - every hard dependency (getComputeDependencies — which deliberately
//     excludes a LOOKUP call's table-name argument, since LOOKUP reads
//     static table data available at initial time) is TIME, DATE, a
//     constant, or another initial-evaluable auxiliary. A bare reference
//     to a table function's auto-computed value is NOT evaluable — that
//     value is derived from the table's input variable each step and has
//     no defined value before the first step.

import { parseEquation, getComputeDependencies, usesDelayOrInitial, usesStochastic } from './equations.js';
import { hasSubscripts } from './subscriptUtils.js';

export function initialEvaluableAuxNames(model) {
  const { stocks = [], flows = [], auxiliaries = [], constants = [], tableFunctions = [] } = model || {};
  const allNames = new Set([...stocks, ...flows, ...auxiliaries, ...constants, ...tableFunctions].map(v => v.name));
  const constNames = new Set(constants.map(c => c.name));
  const auxByName = new Map(auxiliaries.map(a => [a.name, a]));
  const status = new Map(); // name → true | false | 'pending' (cycle guard)

  function evaluable(name) {
    const cached = status.get(name);
    if (cached !== undefined) return cached === true;
    const a = auxByName.get(name);
    if (!a) return false;
    status.set(name, 'pending');
    let ok = !hasSubscripts(a) && !!a.equation;
    if (ok) {
      const r = parseEquation(a.equation, allNames);
      ok = r.ok && !usesDelayOrInitial(r.ast) && !usesStochastic(r.ast);
      if (ok) {
        for (const ref of getComputeDependencies(r.ast)) {
          if (ref === 'TIME' || ref === 'DATE') continue;
          if (constNames.has(ref)) continue;
          if (auxByName.has(ref)) {
            if (status.get(ref) === 'pending' || !evaluable(ref)) { ok = false; break; }
            continue;
          }
          ok = false; // a stock, flow, bare table-function value, or unknown
          break;
        }
      }
    }
    status.set(name, !!ok);
    return !!ok;
  }

  for (const a of auxiliaries) evaluable(a.name);
  return new Set([...status].filter(([, v]) => v === true).map(([n]) => n));
}
