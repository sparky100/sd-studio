import { test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';

function stochasticModel(seed) {
  return buildModel({
    stocks: [{ id: 's1', name: 'S', units: 'units', initialEquation: '100', nonNegative: false }],
    flows: [
      { id: 'f1', name: 'noisyOutflow', units: 'units/time', equation: 'NORMAL(10, 2)', sourceStockId: 's1', destStockId: null, biflow: true },
    ],
    auxiliaries: [
      { id: 'a1', name: 'U', units: 'units', equation: 'UNIFORM(0, 1)' },
    ],
    constants: [], tableFunctions: [], causalLinks: [], goals: [],
    experimentDefaults: { stopTime: 50, dt: 0.5, integrationMethod: 'euler', warmupPeriod: 0, seed, stochasticTerms: true, outputVariables: ['s1'] },
  }, { stopTime: 50, dt: 0.5, integrationMethod: 'euler', seed, stochasticTerms: true, outputVariables: ['s1'] });
}

test('Engine: same model + seed → bit-identical results', () => {
  const r1 = stochasticModel(42).run();
  const r2 = stochasticModel(42).run();
  expect(r1.timeSeries['s1']).toEqual(r2.timeSeries['s1']);
});

test('Engine: different seeds → different results', () => {
  const r1 = stochasticModel(42).run();
  const r2 = stochasticModel(99).run();
  const same = r1.timeSeries['s1'].every((v, i) => v === r2.timeSeries['s1'][i]);
  expect(same).toBe(false);
});

test('no Math.random in src/engine/', async () => {
  const { readFileSync, readdirSync, statSync } = await import('fs');
  const { join } = await import('path');
  const cwd = process.cwd();

  function scanDir(dir) {
    const violations = [];
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      const stat = statSync(full);
      if (stat.isDirectory()) violations.push(...scanDir(full));
      else if (entry.endsWith('.js')) {
        const content = readFileSync(full, 'utf8');
        for (const [i, line] of content.split('\n').entries()) {
          if (line.includes('Math.random') && !line.trimStart().startsWith('//')) {
            violations.push(`${full}:${i + 1}: ${line.trim()}`);
          }
        }
      }
    }
    return violations;
  }

  const violations = scanDir(join(cwd, 'src', 'engine'));
  expect(violations).toHaveLength(0);
});
