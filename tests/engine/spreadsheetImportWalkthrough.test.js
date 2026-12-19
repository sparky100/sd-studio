// The "Spreadsheet Import Walkthrough" template's notes promise specific
// results (≈46% off at first; calibration finds ≈0.0042, ≈0.20 and ≈0.030;
// ≈1.5% after), and its data is what importing the sample workbook gives.
// This keeps the notes, the data and public/samples/streaming-subscribers.xlsx
// truthful together.
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { referenceModels } from '../../src/data/referenceModels.js';
import { buildModel } from '../../src/engine/index.js';
import { validateModel } from '../../src/engine/validator.js';
import { compareEmpiricalData } from '../../src/engine/compareData.js';
import { calibrateModel } from '../../src/engine/calibrate.js';
import { overallFit } from '../../src/engine/fitSummary.js';
import { applyOverrides } from '../../src/engine/applyOverrides.js';
import { readWorkbook, firstUsableSheet, analyseTable, suggestColumns, buildPoints } from '../../src/ui/shared/spreadsheetImport.js';

const template = referenceModels.find(m => m.id === 'ref-spreadsheet-import-walkthrough');
const sample = new URL('../../public/samples/streaming-subscribers.xlsx', import.meta.url);

describe('Spreadsheet Import Walkthrough template', () => {
  test('is valid with no warnings, with data attached to subscribers and cancellations', () => {
    const { errors, warnings } = validateModel(template);
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    expect(template.experimentDefaults).toMatchObject({ startDate: '2024-01-01', timeUnit: 'months' });
    const targets = template.backingLinks.filter(b => b.recordType === 'evidence').map(b => [b.recordId, b.targetId]);
    expect(targets).toEqual([['ev-monthly-subscribers', 'subscribers'], ['ev-monthly-cancellations', 'cancellations']]);
  });

  test('its data is exactly what importing the sample workbook gives', async () => {
    const buf = readFileSync(sample);
    const sheets = await readWorkbook(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    expect(sheets.map(s => s.name)).toEqual(['Read me', 'Monthly data']);
    const idx = firstUsableSheet(sheets);
    expect(sheets[idx].name).toBe('Monthly data');
    const { columns } = analyseTable(sheets[idx].rows);
    const { timeCol, valueCol } = suggestColumns(columns);
    expect(columns[timeCol].label).toBe('Month');
    expect(columns[valueCol].label).toBe('Subscribers');
    const cancCol = columns.find(c => c.label === 'Cancellations').index;
    const ed = template.experimentDefaults;
    const evidence = id => template.evidence.find(e => e.id === id).dataPoints;
    expect(buildPoints(sheets[idx].rows, { timeCol, valueCol, experimentDefaults: ed }).points).toEqual(evidence('ev-monthly-subscribers'));
    expect(buildPoints(sheets[idx].rows, { timeCol, valueCol: cancCol, experimentDefaults: ed }).points).toEqual(evidence('ev-monthly-cancellations'));
  });

  test('starts far from the data, as step 4 says', () => {
    const fit = overallFit(compareEmpiricalData(template, buildModel(template).run()).comparisons);
    expect(fit.verdict).toBe('far');
    expect(fit.gap).toBeGreaterThan(0.4);
    expect(fit.gap).toBeLessThan(0.55);
  });

  test('calibrating the three rates recovers ≈0.0042, ≈0.20 and ≈0.030 and a close fit, as step 5 says', async () => {
    const specs = template.constants.filter(c => c.min !== undefined).map(c => ({ id: c.id, min: c.min, max: c.max }));
    const outcome = await calibrateModel(template, specs, { ...template.experimentDefaults }, { maxEvaluations: 500, restarts: 3, seed: 42 });
    expect(outcome.bestParams.advertising_effect).toBeCloseTo(0.0042, 3);
    expect(outcome.bestParams.word_of_mouth).toBeCloseTo(0.2, 1);
    expect(outcome.bestParams.churn_rate).toBeCloseTo(0.03, 2);
    const { model: fitted } = applyOverrides(template, outcome.bestParams);
    const fit = overallFit(compareEmpiricalData(fitted, buildModel(fitted).run()).comparisons);
    expect(fit.verdict).toBe('close');
    expect(fit.gap).toBeLessThan(0.03);
  }, 60000);
});
