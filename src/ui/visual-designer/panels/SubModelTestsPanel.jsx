import { useMemo, useState } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { IconCheck, IconCircleX } from '../../shared/Icon.jsx';
import { buildModel } from '../../../engine/index.js';
import { validateModel } from '../../../engine/validator.js';
import { isInterfaceDeclared, subModelPorts } from '../../../engine/subModelInterface.js';
import { TEST_METRICS, TEST_METRIC_LABEL, TEST_REASON_LABEL } from '../../../engine/modelTests.js';
import {
  scopedTests,
  defaultDrivers,
  runSubModelTests,
  recordSubModelRun,
  captureSubModelTest,
  subModelTestStatus,
} from '../../../engine/subModelTests.js';

// The Inspector's "Test on its own" section for a sub-model with a
// declared interface (ADR-042 Phase 2).
//
// The sub-model is lifted out as a standalone model with its input ports
// driven (src/engine/subModelHarness.js), run, and its own tests checked
// against that run. A sub-model that passes alone carries the badge
// "Tested in isolation: n/n passing" until its structure changes. That
// says the part behaves as recorded when its inputs are held as given. It
// does not say the composed model is right: feedback across boundaries is
// not exercised here, so the whole-model tests and loop dominance still
// decide that.

const DRIVER_FIELDS = {
  constant: [['value', 'value']],
  step: [['height', 'height'], ['time', 'at']],
  ramp: [['slope', 'slope'], ['start', 'from'], ['end', 'to']],
  pulse: [['height', 'height'], ['start', 'from'], ['width', 'width']],
};
const DRIVER_LABEL = { constant: 'Constant', step: 'Step', ramp: 'Ramp', pulse: 'Pulse' };

function runModel(m) {
  const errors = validateModel(m).errors;
  if (errors.length) throw new Error(errors[0]);
  return buildModel(m, m.experimentDefaults).run();
}

function fmt(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '';
  const abs = Math.abs(v);
  return abs >= 10000 ? v.toFixed(0) : abs >= 100 ? v.toFixed(1) : v.toFixed(2);
}

export default function SubModelTestsPanel({ model, subModelId, onChange }) {
  const { C: d } = useTheme();
  const subModel = (model.subModels || []).find(sm => sm && sm.id === subModelId);
  const declared = isInterfaceDeclared(subModel);

  const [report, setReport] = useState(null);
  const [drivers, setDrivers] = useState(null);
  const [pickVariable, setPickVariable] = useState('');
  const [pickMetric, setPickMetric] = useState('final');
  const [message, setMessage] = useState('');

  const tests = useMemo(() => scopedTests(model, subModelId), [model, subModelId]);
  const status = useMemo(() => subModelTestStatus(model, subModelId), [model, subModelId]);
  const inputPorts = useMemo(() => subModelPorts(model, subModelId).filter(p => p.port === 'in'), [model, subModelId]);
  const members = useMemo(() => {
    const out = [];
    for (const key of ['stocks', 'flows', 'auxiliaries']) {
      for (const v of model[key] || []) if ((v.subModelId ?? v.sectorId) === subModelId && !v.port) out.push(v);
    }
    return out;
  }, [model, subModelId]);

  if (!subModel || !declared) return null;

  const current = drivers || defaultDrivers(model, subModelId);

  const label = { fontSize: '10px', fontWeight: t.fontWeight.bold, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 };
  const small = { fontSize: t.fontSize.xs, color: d.textMuted };
  const button = primary => ({
    padding: '6px 10px', minHeight: '32px', cursor: onChange ? 'pointer' : 'default', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.medium,
    borderRadius: t.radius.sm, border: `1px solid ${primary ? d.accent : d.border}`,
    background: primary ? d.accent : 'none', color: primary ? (d.surface || '#fff') : d.text,
  });
  const input = { width: '64px', padding: '4px 6px', fontSize: t.fontSize.xs, background: d.bg, color: d.text, border: `1px solid ${d.border}`, borderRadius: t.radius.sm };

  function setDriver(portId, next) {
    setDrivers({ ...current, [portId]: next });
  }

  function changeKind(portId, kind) {
    const fresh = { kind };
    for (const [field] of DRIVER_FIELDS[kind]) fresh[field] = 0;
    if (kind === 'constant') fresh.value = current[portId]?.value ?? 0;
    setDriver(portId, fresh);
  }

  function run() {
    const result = runSubModelTests(model, subModelId, runModel);
    setReport(result);
    setMessage('');
    onChange?.(recordSubModelRun(model, subModelId, result, { testedAt: new Date().toISOString() }));
  }

  function record() {
    if (!pickVariable) return;
    const r = captureSubModelTest(model, subModelId, {
      id: `st${Date.now().toString(36)}`,
      variableId: pickVariable,
      metric: pickMetric,
      time: pickMetric === 'at' ? model.experimentDefaults?.stopTime : undefined,
      drivers: current,
      capturedAt: new Date().toISOString(),
      runModel,
    });
    if (r.error) { setMessage(r.error); return; }
    setMessage('');
    setReport(null);
    onChange({ ...model, tests: [...(model.tests || []), r.test] });
    setPickVariable('');
  }

  function removeTest(id) {
    setReport(null);
    onChange({ ...model, tests: (model.tests || []).filter(x => x.id !== id) });
  }

  const outcomeOf = id => report?.outcomes?.find(o => o?.id === id);
  const badgeTone = status.state === 'passing' ? d.success : status.state === 'changed' ? d.warning : d.textMuted;

  return (
    <div data-testid="submodel-tests" style={{ display: 'flex', flexDirection: 'column', gap: t.space.md }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, flexWrap: 'wrap' }}>
        <span style={{ ...label, marginBottom: 0 }}>Test on its own</span>
        {status.label && (
          <span
            data-testid="submodel-tests-badge"
            style={{ fontSize: '10px', fontWeight: t.fontWeight.bold, padding: '1px 8px', borderRadius: t.radius.full, background: badgeTone + '22', color: badgeTone }}
          >{status.label}</span>
        )}
      </div>
      <div style={small}>
        Runs this sub-model by itself with its inputs held as you set them below. Passing here does not mean
        the whole model is right: connections back into it are not exercised, so the whole-model tests still decide that.
      </div>

      <div>
        <div style={label}>Inputs</div>
        {inputPorts.length === 0 && <div style={small}>No input ports: it reads nothing from outside.</div>}
        {inputPorts.map(port => {
          const dr = current[port.id] || { kind: 'constant', value: 0 };
          const kind = DRIVER_FIELDS[dr.kind] ? dr.kind : 'constant';
          return (
            <div key={port.id} style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
              <span style={{ fontSize: t.fontSize.xs, color: d.text, minWidth: '110px', flex: '1 1 110px' }}>
                {port.name}{port.units ? <span style={small}>{` (${port.units})`}</span> : null}
              </span>
              <select
                aria-label={`Driver for ${port.name}`}
                value={kind}
                onChange={e => changeKind(port.id, e.target.value)}
                style={{ ...input, width: 'auto' }}
              >
                {Object.keys(DRIVER_FIELDS).map(k => <option key={k} value={k}>{DRIVER_LABEL[k]}</option>)}
              </select>
              {DRIVER_FIELDS[kind].map(([field, text]) => (
                <label key={field} style={{ ...small, display: 'flex', alignItems: 'center', gap: 3 }}>
                  {text}
                  <input
                    type="number"
                    step="any"
                    aria-label={`${port.name} ${text}`}
                    value={dr[field] ?? 0}
                    onChange={e => setDriver(port.id, { ...dr, kind, [field]: Number(e.target.value) })}
                    style={input}
                  />
                </label>
              ))}
            </div>
          );
        })}
      </div>

      <div>
        <div style={label}>{`Tests (${tests.length})`}</div>
        {tests.length === 0 && <div style={small}>No tests yet. Record what this sub-model gives with the inputs above.</div>}
        {tests.map(test => {
          const o = outcomeOf(test.id);
          return (
            <div key={test.id} style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 3, fontSize: t.fontSize.xs }}>
              {o?.evaluated && (
                <span style={{ display: 'flex', color: o.passed ? d.success : d.danger }}>
                  {o.passed ? <IconCheck size={12} /> : <IconCircleX size={12} />}
                </span>
              )}
              <span style={{ color: d.text, flex: '1 1 120px' }}>{test.label || test.variableId}</span>
              <span style={small}>{`expected ${fmt(test.expected)}`}</span>
              {o?.evaluated && !o.passed && o.reason !== 'non-finite' && <span style={{ color: d.danger }}>{`got ${fmt(o.actual)}`}</span>}
              {o && !o.evaluated && <span style={{ color: d.warning }}>{TEST_REASON_LABEL[o.reason] || 'could not be checked'}</span>}
              {onChange && (
                <button onClick={() => removeTest(test.id)} aria-label={`Delete test ${test.label || test.variableId}`} style={{ ...button(false), minHeight: 24, padding: '1px 6px' }}>✕</button>
              )}
            </div>
          );
        })}
        {report?.consistency && !report.consistency.ok && (
          <div role="status" style={{ fontSize: t.fontSize.xs, color: d.warning, marginTop: 4 }}>
            {report.consistency.unbound.length > 0
              ? `Its interface is incomplete: it still reads ${report.consistency.unbound.join(', ')} from outside without an input port.`
              : `Its interface is incomplete: driven by what its inputs saw in the full model, ${report.consistency.mismatches.map(m => m.name).join(', ')} does not reproduce the full run.`}
          </div>
        )}
        {report?.errors?.length > 0 && (
          <div role="status" style={{ fontSize: t.fontSize.xs, color: d.warning, marginTop: 4 }}>{report.errors[0]}</div>
        )}
        {report && report.passing && (
          <div role="status" style={{ fontSize: t.fontSize.xs, color: d.success, marginTop: 4 }}>
            {`All ${report.summary.total} pass on its own, and its inputs reproduce the full model's run.`}
          </div>
        )}
      </div>

      {onChange && (
        <div style={{ display: 'flex', gap: t.space.sm, flexWrap: 'wrap', alignItems: 'center' }}>
          <select aria-label="Variable to record" value={pickVariable} onChange={e => setPickVariable(e.target.value)} style={{ ...input, width: 'auto', maxWidth: '150px' }}>
            <option value="">Record a test on…</option>
            {members.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
          <select aria-label="Measure" value={pickMetric} onChange={e => setPickMetric(e.target.value)} style={{ ...input, width: 'auto' }}>
            {TEST_METRICS.filter(m => m !== 'at').map(m => <option key={m} value={m}>{TEST_METRIC_LABEL[m]}</option>)}
          </select>
          <button onClick={record} disabled={!pickVariable} style={{ ...button(false), opacity: pickVariable ? 1 : 0.5 }}>Record</button>
          <button onClick={run} disabled={tests.length === 0} style={{ ...button(true), opacity: tests.length ? 1 : 0.5 }}>Run on its own</button>
        </div>
      )}
      {message && <div role="alert" style={{ fontSize: t.fontSize.xs, color: d.danger }}>{message}</div>}
    </div>
  );
}
