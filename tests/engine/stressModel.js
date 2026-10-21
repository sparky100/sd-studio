// The synthetic stress model: 50 stocks, 100 flows (2 per stock, chained
// around a ring so every stock has one inflow and one outflow), 200
// auxiliaries (4 per stock, each a simple function of one stock — no
// aux-to-aux dependencies, so the topological sort stays trivial and this
// purely stresses per-step evaluation volume and output collection, not
// dependency resolution).
//
// It lives in its own module so the results baseline and the benchmark
// register use the SAME model — a baseline of a slightly different
// stress model would be a baseline of nothing.
//
// `stopTime` is a parameter because the two callers want different
// things: the benchmark register wants the long run (40,000 steps) to
// measure throughput, and the results baseline wants a short one it can
// check in a test's time budget. The model's STRUCTURE is identical, so
// the baseline still covers the evaluator at volume.
export function buildStressModel({ stopTime = 4000 } = {}) {
  const N_STOCKS = 50;
  const stocks = [];
  const flows = [];
  const auxiliaries = [];
  for (let i = 0; i < N_STOCKS; i++) {
    stocks.push({ id: `s${i}`, name: `S${i}`, units: 'units', initialEquation: '100', nonNegative: false });
  }
  for (let i = 0; i < 100; i++) {
    const from = i % N_STOCKS;
    const to = (i + 1) % N_STOCKS;
    flows.push({ id: `f${i}`, name: `F${i}`, units: 'units/t', equation: `0.001 * S${from}`, sourceStockId: `s${from}`, destStockId: `s${to}`, biflow: false });
  }
  for (let i = 0; i < 200; i++) {
    const src = i % N_STOCKS;
    auxiliaries.push({ id: `a${i}`, name: `A${i}`, units: '', equation: `S${src} * 0.5 + ${i}` });
  }
  // The same shape the benchmark register's helper builds — its defaults
  // first, then the model's own lists — so the results baseline and the
  // benchmark measure the SAME model.
  return {
    stocks: [], flows: [], auxiliaries: [], constants: [],
    tableFunctions: [], causalLinks: [], goals: [],
    experimentDefaults: {
      stopTime, dt: 0.1, integrationMethod: 'rk4', warmupPeriod: 0, seed: 42, stochasticTerms: false,
      outputVariables: [...stocks, ...flows, ...auxiliaries].map(v => v.id),
    },
    stocks, flows, auxiliaries,
  };
}

export default buildStressModel;
