// validateModel(modelJson) → { errors: string[], warnings: string[] }
// Never throws. Errors block execution. Warnings shown but do not block.

import { parseEquation, getReferencedVariables, getDelayTimeConstants } from './equations.js';
import { topologicalSort } from './integrator.js';

export function validateModel(modelJson) {
  const errors = [];
  const warnings = [];

  if (!modelJson || typeof modelJson !== 'object') {
    return { errors: ['Model is not a valid object'], warnings: [] };
  }

  const {
    stocks = [],
    flows = [],
    auxiliaries = [],
    constants = [],
    tableFunctions = [],
    experimentDefaults = {},
  } = modelJson;

  // Build complete variable name sets
  const stockIds   = new Set(stocks.map(s => s.id));
  const stockNames = new Set(stocks.map(s => s.name));
  const allNames   = new Set([
    ...stocks.map(s => s.name),
    ...flows.map(f => f.name),
    ...auxiliaries.map(a => a.name),
    ...constants.map(c => c.name),
    ...tableFunctions.map(t => t.name),
    'TIME',
  ]);

  // ── E1: Missing equation ─────────────────────────────────────────────────────
  for (const s of stocks) {
    if (!s.initialEquation || s.initialEquation.trim() === '') {
      errors.push(`Stock '${s.name}': missing initial equation.`);
    }
  }
  for (const f of flows) {
    if (!f.equation || f.equation.trim() === '') {
      errors.push(`Flow '${f.name}': missing equation.`);
    }
  }
  for (const a of auxiliaries) {
    if (!a.equation || a.equation.trim() === '') {
      errors.push(`Auxiliary '${a.name}': missing equation.`);
    }
  }

  // ── E2 & E3: Parse equations and check undefined references ──────────────────
  const parsedAuxs = {};
  const parsedFlows = {};
  const parsedStockInitials = {};

  for (const s of stocks) {
    if (!s.initialEquation) continue;
    const result = parseEquation(s.initialEquation, allNames);
    if (!result.ok) {
      errors.push(`Stock '${s.name}': equation parse error — ${result.error}`);
    } else {
      parsedStockInitials[s.id] = result.ast;
      // E5: initial value must not reference another stock
      const refs = getReferencedVariables(result.ast);
      for (const ref of refs) {
        if (ref === 'TIME') continue;
        const referencedStock = stocks.find(st => st.name === ref && st.id !== s.id);
        if (referencedStock) {
          errors.push(`Stock '${s.name}': initial value must not reference another stock ('${ref}').`);
        }
      }
    }
  }

  for (const f of flows) {
    if (!f.equation) continue;
    const result = parseEquation(f.equation, allNames);
    if (!result.ok) {
      errors.push(`Flow '${f.name}': equation parse error — ${result.error}`);
    } else {
      parsedFlows[f.id] = result.ast;
    }
  }

  for (const a of auxiliaries) {
    if (!a.equation) continue;
    const result = parseEquation(a.equation, allNames);
    if (!result.ok) {
      errors.push(`Auxiliary '${a.name}': equation parse error — ${result.error}`);
    } else {
      parsedAuxs[a.id] = result.ast;
    }
  }

  // ── E4: Auxiliary cycle ───────────────────────────────────────────────────────
  try {
    topologicalSort(auxiliaries, flows, constants);
  } catch (e) {
    errors.push(`Circular dependency among auxiliaries: ${e.message.replace('Circular dependency detected among auxiliaries: ', '')}`);
  }

  // ── E6: DT zero or negative ───────────────────────────────────────────────────
  if (experimentDefaults.dt !== undefined && experimentDefaults.dt !== null) {
    if (Number(experimentDefaults.dt) <= 0) {
      errors.push('Experiment: DT must be positive.');
    }
  }

  // ── W1: Missing units ─────────────────────────────────────────────────────────
  for (const v of [...stocks, ...flows, ...auxiliaries, ...constants]) {
    if (!v.units || v.units.trim() === '') {
      const kind = stocks.includes(v) ? 'Stock' : flows.includes(v) ? 'Flow' : auxiliaries.includes(v) ? 'Auxiliary' : 'Constant';
      warnings.push(`${kind} '${v.name}': no units defined. Dimensional analysis skipped.`);
    }
  }

  // ── W2: DT too large relative to shortest delay ───────────────────────────────
  if (experimentDefaults.dt && experimentDefaults.dt > 0) {
    let shortestT = Infinity;
    const allEqs = [
      ...flows.map(f => f.equation),
      ...auxiliaries.map(a => a.equation),
    ];
    for (const eq of allEqs) {
      if (!eq) continue;
      const r = parseEquation(eq, allNames);
      if (!r.ok) continue;
      const tcs = getDelayTimeConstants(r.ast);
      for (const tc of tcs) { if (tc > 0) shortestT = Math.min(shortestT, tc); }
    }
    if (isFinite(shortestT) && experimentDefaults.dt > shortestT / 4) {
      warnings.push(`DT=${experimentDefaults.dt} may be too large for delay time ${shortestT}. Consider DT ≤ ${shortestT / 4}.`);
    }
  }

  // ── W3: Orphaned variable (aux not referenced anywhere and not in outputs) ────
  const outputIds = new Set(experimentDefaults.outputVariables || []);
  const allEqText = [
    ...flows.map(f => f.equation || ''),
    ...auxiliaries.map(a => a.equation || ''),
    ...stocks.map(s => s.initialEquation || ''),
  ].join(' ');

  for (const a of auxiliaries) {
    if (outputIds.has(a.id)) continue;
    // Check if aux name appears in any other equation
    let referenced = false;
    for (const otherA of auxiliaries) {
      if (otherA.id === a.id || !otherA.equation) continue;
      if (otherA.equation.includes(a.name)) { referenced = true; break; }
    }
    if (!referenced) {
      for (const f of flows) {
        if (f.equation && f.equation.includes(a.name)) { referenced = true; break; }
      }
    }
    if (!referenced) {
      warnings.push(`Auxiliary '${a.name}': not referenced by any other variable and not declared as an output.`);
    }
  }

  // ── W4: Unconnected stock ─────────────────────────────────────────────────────
  for (const s of stocks) {
    const hasFlow = flows.some(f => f.sourceStockId === s.id || f.destStockId === s.id);
    if (!hasFlow) {
      warnings.push(`Stock '${s.name}': has no flows. Should this be a constant?`);
    }
  }

  return { errors, warnings };
}
