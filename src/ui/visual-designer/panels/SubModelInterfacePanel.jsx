import { useMemo } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import {
  isInterfaceDeclared,
  subModelPorts,
  subModelInterfaceIssues,
  declareSubModelInterface,
} from '../../../engine/subModelInterface.js';

// The Inspector's "Interface" section for a selected sub-model (ADR-042).
//
// An open sub-model is pure grouping: its boundary is worked out from the
// equations each time. Declaring an interface turns that boundary into
// named ports (src/engine/subModelInterface.js) that the validator then
// checks. This panel shows which state the sub-model is in, lists its
// ports, lists any crossing that skips one, and offers the one-step
// declare / update / remove actions. Without `onChange` (a read-only
// canvas) it shows the same facts with no buttons.

const PORT_GROUPS = [
  { port: 'in', title: 'Inputs', empty: 'No inputs — it reads nothing from outside.' },
  { port: 'out', title: 'Outputs', empty: 'No outputs — nothing outside reads it.' },
  { port: 'flow', title: 'Flow ports', empty: 'No flows cross its boundary.' },
];

// Clears the interface and every member's port flag. Input-port
// auxiliaries stay, as ordinary auxiliaries: deleting them would break the
// inside equations that read them, and the run is the same either way.
export function removeSubModelInterface(model, subModelId) {
  const strip = v => {
    if (!v || (v.subModelId ?? v.sectorId) !== subModelId || v.port === undefined) return v;
    const { port, ...rest } = v; // eslint-disable-line no-unused-vars
    return rest;
  };
  const updated = { ...model };
  for (const key of ['stocks', 'flows', 'auxiliaries', 'constants']) {
    if (model[key]) updated[key] = model[key].map(strip);
  }
  updated.subModels = (model.subModels || []).map(sm => {
    if (!sm || sm.id !== subModelId) return sm;
    const { interface: _iface, ...rest } = sm; // eslint-disable-line no-unused-vars
    return rest;
  });
  return updated;
}

export default function SubModelInterfacePanel({ model, subModelId, onChange, onSelect }) {
  const { C: d } = useTheme();
  const subModel = (model.subModels || []).find(sm => sm && sm.id === subModelId);
  const declared = isInterfaceDeclared(subModel);

  const ports = useMemo(() => subModelPorts(model, subModelId), [model, subModelId]);
  const issues = useMemo(() => subModelInterfaceIssues(model, subModelId), [model, subModelId]);
  // What "Declare interface" would do, so the button can say so before
  // anyone presses it.
  const preview = useMemo(
    () => (declared ? null : declareSubModelInterface(model, subModelId)),
    [declared, model, subModelId],
  );
  // Crossings the declare action can fix. A wrongly placed port flag or a
  // units mismatch needs the modeller's own decision.
  const fixable = issues.some(i => i.type.startsWith('undeclared-'));

  if (!subModel) return null;

  const label = { fontSize: '10px', fontWeight: t.fontWeight.bold, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 };
  const button = primary => ({
    padding: '6px 10px', minHeight: '32px', cursor: 'pointer', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.medium,
    borderRadius: t.radius.sm, border: `1px solid ${primary ? d.accent : d.border}`,
    background: primary ? d.accent : 'none', color: primary ? (d.surface || '#fff') : d.text,
  });

  function declare() {
    onChange(declareSubModelInterface(model, subModelId).model);
  }

  return (
    <div data-testid="submodel-interface" style={{ display: 'flex', flexDirection: 'column', gap: t.space.md }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm }}>
        <span style={{ ...label, marginBottom: 0 }}>Interface</span>
        <span
          data-testid="submodel-interface-status"
          style={{
            fontSize: '10px', fontWeight: t.fontWeight.bold, padding: '1px 8px', borderRadius: t.radius.full,
            background: (declared ? d.accent : d.textMuted) + '22', color: declared ? d.accent : d.textMuted,
          }}
        >{declared ? 'Declared' : 'Open'}</span>
      </div>

      {!declared && (
        <>
          <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
            This sub-model only groups variables. Its boundary is worked out from the equations each time.
            Declaring an interface gives it named input and output ports, and the validator then warns about
            any connection that skips one. Runs are unchanged.
          </div>
          {onChange && preview && (
            <button onClick={declare} style={{ ...button(true), alignSelf: 'flex-start' }}>
              {`Declare interface${preview.created.length > 0 ? ` (adds ${preview.created.length} input port${preview.created.length === 1 ? '' : 's'})` : ''}`}
            </button>
          )}
        </>
      )}

      {declared && PORT_GROUPS.map(group => {
        const list = ports.filter(p => p.port === group.port);
        return (
          <div key={group.port} data-testid={`submodel-ports-${group.port}`}>
            <div style={label}>{group.title}</div>
            {list.length === 0
              ? <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>{group.empty}</div>
              : list.map(p => (
                <div key={p.id} style={{ fontSize: t.fontSize.xs, color: d.text, marginBottom: 2 }}>
                  <button
                    onClick={() => onSelect?.(p.id, p.kind)}
                    style={{ background: 'none', border: 'none', padding: 0, cursor: onSelect ? 'pointer' : 'default', fontSize: 'inherit', fontWeight: t.fontWeight.semibold, color: d.accent, textDecoration: onSelect ? 'underline' : 'none', textDecorationColor: d.accent + '55' }}
                  >{p.name}</button>
                  {p.units && <span style={{ color: d.textMuted }}>{` (${p.units})`}</span>}
                </div>
              ))}
          </div>
        );
      })}

      {declared && issues.length > 0 && (
        <div data-testid="submodel-interface-issues">
          <div style={{ ...label, color: d.warning }}>{`Boundary warnings (${issues.length})`}</div>
          {issues.map((issue, i) => (
            <div key={`${issue.type}-${issue.variableId}-${i}`} style={{ fontSize: t.fontSize.xs, color: d.text, marginBottom: 3 }}>
              {issue.message.replace(/^Sub-model '[^']*': /, '')}
            </div>
          ))}
        </div>
      )}

      {declared && onChange && (
        <div style={{ display: 'flex', gap: t.space.sm, flexWrap: 'wrap' }}>
          {fixable && <button onClick={declare} style={button(true)} title="Add the missing ports for the warnings above">Update ports</button>}
          <button
            onClick={() => onChange(removeSubModelInterface(model, subModelId))}
            style={button(false)}
            title="Back to plain grouping. Input-port auxiliaries stay as ordinary auxiliaries, so equations and runs are unchanged."
          >Remove interface</button>
        </div>
      )}
    </div>
  );
}
