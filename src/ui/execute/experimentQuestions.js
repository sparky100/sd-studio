// Explain direct equation/stock-flow relationships, not predicted run outcomes.
// Works on the model structure rather than template IDs or parameter names.
export function readableName(name) {
  return String(name || '').replace(/_/g, ' ').replace(/([a-z0-9])([A-Z][a-z])/g, (_, a, b) => `${a} ${b[0].toLowerCase()}${b.slice(1)}`).replace(/([a-z])([A-Z]{2,})/g, '$1 $2');
}

function factors(ast) {
  return ast?.type === 'BinOp' && ast.op === '*' ? [...factors(ast.left), ...factors(ast.right)] : [ast];
}

function productRate(ast, name, constants) {
  const parts = factors(ast);
  if (parts.length < 2 || parts.filter(p => p?.type === 'Var' && p.name === name).length !== 1) return false;
  return parts.every(p => {
    if (p?.type === 'Num') return p.value > 0;
    if (p?.type !== 'Var') return false;
    const c = constants.find(c => c.name === p.name);
    return !c || typeof c.value !== 'number' || c.value > 0;
  });
}

export function experimentQuestion(model, control, constant, references, readers, asts) {
  const label = readableName(control.name);
  const flows = model.flows || [];
  const stocks = model.stocks || [];
  const flow = references.find(v => flows.includes(v));
  const source = stocks.find(s => s.id === flow?.sourceStockId);
  const dest = stocks.find(s => s.id === flow?.destStockId);
  const ast = flow && asts.get(flow.name);
  const flowLabel = flow && readableName(flow.name);
  const product = flow && productRate(ast, constant.name, model.constants || []);
  const division = flow && ast?.type === 'BinOp' && ast.op === '/' && ast.right.type === 'Var' && ast.right.name === constant.name;

  // Follow actual equation reads and stock-flow connections to select outputs.
  const reached = new Set([constant.name]);
  const queue = [constant.name];
  while (queue.length) {
    const name = queue.shift();
    for (const next of readers.get(name) || []) {
      const influenced = [next];
      if (flows.includes(next)) influenced.push(...stocks.filter(s => s.id === next.sourceStockId || s.id === next.destStockId));
      for (const v of influenced) if (!reached.has(v.name)) { reached.add(v.name); queue.push(v.name); }
    }
  }
  const variables = [...stocks, ...flows, ...(model.auxiliaries || [])];
  const selected = (model.experimentDefaults?.outputVariables || []).map(id => variables.find(v => v.id === id)).filter(v => v && reached.has(v.name));
  const outputs = (selected.length ? selected : stocks.filter(s => reached.has(s.name))).slice(0, 3).map(v => v.name);
  const affected = [...new Set([source, dest].filter(Boolean))];
  let reason;
  let question;
  if (product) {
    question = `What happens if ${flowLabel} becomes stronger or weaker?`;
    reason = `With the other inputs held fixed and positive, raising ${label} increases ${flowLabel}; lowering it reduces that flow.`;
  } else if (division) {
    question = `What happens if ${flowLabel} happens faster or slower?`;
    reason = `For positive values, ${label} divides the flow in this equation. A smaller value speeds up ${flowLabel}; a larger value slows it down, with other inputs held fixed.`;
  } else {
    question = `How could changing ${label} affect ${readableName(references[0].name)}?`;
    reason = `${label} is used to calculate ${references.map(v => readableName(v.name)).join(', ')}. Its effect may depend on other inputs or on which part of the equation is active; compare the runs rather than assuming a direction.`;
  }
  if (source && dest) reason += ` A positive flow transfers an amount from ${readableName(source.name)} to ${readableName(dest.name)}.`;
  else if (source) reason += ` A positive flow reduces ${readableName(source.name)}.`;
  else if (dest) reason += ` A positive flow increases ${readableName(dest.name)}.`;
  const feedback = [...new Set(affected.flatMap(s => (readers.get(s.name) || []).filter(v => flows.includes(v) && v !== flow).map(v => readableName(v.name))))].slice(0, 2);
  if (feedback.length) reason += ` Changes in ${affected.map(s => readableName(s.name)).join(' and ')} can also affect ${feedback.join(' and ')}, feeding back into later changes.`;
  const watch = outputs.length
    ? `Compare ${outputs.map(readableName).join(' and ')} over time: how large are the changes, when do they occur, and do they settle or continue?`
    : 'Choose outputs connected to this relationship, then compare their size and timing over the run.';
  return { question, reason, watch, outputs,
    relationships: references.map(v => ({ name: v.name, equation: v.equation })),
  };
}
