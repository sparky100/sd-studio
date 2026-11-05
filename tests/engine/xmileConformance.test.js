import { describe, test, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { xmileToModelJson, modelJsonToXmile } from '../../src/engine/xmile.js';
import { runModel } from '../../src/engine/integrator.js';
import { validateModel } from '../../src/engine/validator.js';
import { canonicalXmileName } from '../../src/engine/xmileNames.js';

// Real XMILE files from the SDXorg test suite (tests/fixtures/xmile-sdxorg),
// each checked against the reference tool's own output: imported, and
// imported after a round trip through Loop's exporter.

const ROOT = path.resolve(__dirname, '../fixtures/xmile-sdxorg');

function readExpected(dir) {
  for (const f of ['output.csv', 'output.tab']) {
    const p = path.join(dir, f);
    if (!fs.existsSync(p)) continue;
    const sep = f.endsWith('.tab') ? '\t' : ',';
    const lines = fs.readFileSync(p, 'utf8').trim().split(/\r\n|\r|\n/);
    const head = lines[0].split(sep).map(h => h.trim().replace(/^"|"$/g, ''));
    return { head, rows: lines.slice(1).map(l => l.split(sep).map(Number)) };
  }
  return null;
}

// Compares every expected column Loop has a variable for; returns the
// number of points compared and the first few mismatches.
function compare(model, expected) {
  const all = [...model.stocks, ...model.flows, ...model.auxiliaries, ...model.constants, ...model.tableFunctions];
  const run = runModel(model, { ...model.experimentDefaults, outputVariables: all.map(v => v.id) });
  const byCanon = new Map(all.map(v => [canonicalXmileName(v.name), v]));
  const tcol = expected.head.findIndex(h => /^time$/i.test(h));
  let compared = 0;
  const bad = [];
  for (let c = 0; c < expected.head.length; c++) {
    if (c === tcol) continue;
    const m = /^(.*)\[(.*)\]$/.exec(expected.head[c]);
    const base = m ? m[1] : expected.head[c];
    const dot = base.indexOf('.');
    const v = byCanon.get(canonicalXmileName(base))
      || (dot > 0 ? byCanon.get(canonicalXmileName(`${base.slice(dot + 1)} (${base.slice(0, dot)})`)) : null);
    const series = v && run.timeSeries[v.id];
    if (!series) continue;
    for (const row of expected.rows) {
      const want = row[c];
      if (!Number.isFinite(want)) continue;
      const i = run.timeAxis.findIndex(t => Math.abs(t - row[tcol]) < 1e-9);
      if (i < 0) continue;
      let got = series[i];
      if (m && got && typeof got === 'object') got = got[m[2].split(',').map(s => s.trim()).join('|')];
      if (typeof got !== 'number') continue;
      compared++;
      if (!(Math.abs(got - want) <= 1e-3 * Math.max(1, Math.abs(want)))) {
        bad.push(`${expected.head[c]} at ${row[tcol]}: got ${got}, expected ${want}`);
        break;
      }
    }
  }
  return { compared, bad: bad.slice(0, 3) };
}

const cases = fs.readdirSync(ROOT, { withFileTypes: true }).filter(d => d.isDirectory()).flatMap(d => {
  const dir = path.join(ROOT, d.name);
  return fs.readdirSync(dir).filter(f => /\.(xmile|stmx)$/.test(f)).map(f => ({ name: `${d.name}/${f}`, file: path.join(dir, f), dir }));
});

describe('SDXorg XMILE test models', () => {
  test('the fixture set is present', () => {
    expect(cases.length).toBeGreaterThanOrEqual(20);
  });

  for (const c of cases) {
    test(`${c.name} matches the reference output`, () => {
      const expected = readExpected(c.dir);
      const { model } = xmileToModelJson(fs.readFileSync(c.file, 'utf8'));
      expect(validateModel(model, { errorsOnly: true }).errors).toEqual([]);
      const result = compare(model, expected);
      expect(result.bad).toEqual([]);
      expect(result.compared).toBeGreaterThan(0);
    });

    test(`${c.name} still matches after export to XMILE and back`, () => {
      const expected = readExpected(c.dir);
      const { model } = xmileToModelJson(fs.readFileSync(c.file, 'utf8'));
      const { model: again } = xmileToModelJson(modelJsonToXmile(model));
      expect(validateModel(again, { errorsOnly: true }).errors).toEqual([]);
      const result = compare(again, expected);
      expect(result.bad).toEqual([]);
      expect(result.compared).toBeGreaterThan(0);
    });
  }
});
