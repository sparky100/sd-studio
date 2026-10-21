// Time the published UK energy model — a single run, and the five-variant
// batch the published case comparison does.
import { buildModel } from '../src/engine/index.js';

const base = 'https://znkknldzdfajcrpabtmg.supabase.co';
const js = await (await fetch('https://loop.simmodlr.app/assets/index-D8wtzLLb.js')).text();
const key = (js.match(/eyJ[A-Za-z0-9._-]{40,}/) || [])[0];
const r = await fetch(`${base}/rest/v1/rpc/get_published_simulator`, {
  method: 'POST',
  headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ p_model_id: '9cf277d5-7eb2-4c6e-a0e9-895908f2b064' }),
});
const payload = await r.json();
const model = payload.model.model_json;

const ed = model.experimentDefaults || {};
const config = {
  stopTime: ed.stopTime || 100,
  dt: ed.dt || 0.25,
  integrationMethod: ed.integrationMethod || 'rk4',
  warmupPeriod: ed.warmupPeriod || 0,
  seed: 12345,
  stochasticTerms: !!ed.stochasticTerms,
  outputVariables: ed.outputVariables || [],
  timeUnit: ed.timeUnit,
  startDate: ed.startDate,
};
const steps = Math.round((config.stopTime - (ed.startTime ?? 0)) / config.dt);
console.log(`Model: ${payload.title}`);
console.log(`Steps per run: ${steps} (dt ${config.dt}, stop ${config.stopTime}, ${config.integrationMethod})`);
console.log(`Variables: ${(model.stocks || []).length} stocks, ${(model.flows || []).length} flows, ${(model.auxiliaries || []).length} auxiliaries, ${(model.constants || []).length} constants, ${(model.tableFunctions || []).length} table functions`);

// One run.
let t0 = performance.now();
const result = buildModel(JSON.parse(JSON.stringify(model)), config).run();
const one = performance.now() - t0;
console.log(`\nOne run: ${one.toFixed(0)} ms`);

// The five-variant batch the case comparison does (baseline + 4 cases).
const t1 = performance.now();
for (let i = 0; i < 5; i++) buildModel(JSON.parse(JSON.stringify(model)), config).run();
const five = performance.now() - t1;
console.log(`Five variants (the comparison): ${five.toFixed(0)} ms`);
console.log(`\nRecorded points: ${result.timeAxis.length}, series: ${Object.keys(result.timeSeries).length}`);
