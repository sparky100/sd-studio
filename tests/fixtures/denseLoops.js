// A model with far more feedback loops than the loop search lists: nine
// stocks, each linked to every other (the complete digraph on 9 nodes has
// over 60,000 elementary cycles). No flows, so it runs trivially.
export function denseLoopModel(n = 9) {
  const stocks = Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `S${i}`, initialEquation: '1', units: 'u' }));
  const causalLinks = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) causalLinks.push({ id: `c${i}_${j}`, fromId: `s${i}`, toId: `s${j}`, polarity: '+' });
  return { id: 'dense', name: 'Dense', stocks, flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks, goals: [], experimentDefaults: { stopTime: 4, dt: 1, integrationMethod: 'euler' } };
}
