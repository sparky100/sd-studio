import { useState } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { IconTarget } from '../../shared/Icon.jsx';

// The Readable dimension, in the Model tab beside Coverage (ADR-044's "name
// this part" work, October 2026).
//
// A list of things a reader would trip over, never a score, and never a
// restatement of another surface: these ARE the W24/W25 findings, and this is
// their only list. Health used to print them again under its own "Readability"
// group; it now shows one pointer row ("2 readability notes — see the
// Readability section below") so a reader cannot meet the same note twice.
// What this section adds is the block worth naming, with the two affordances a
// warning needs to be actionable —
//
//   - the variable name selects it on the canvas, and the Inspector opens on
//     the formula outline, already expanded;
//   - Copy puts the block on the clipboard, so it can be pasted into a new
//     variable through the flow the author already uses.
//
// No "split it for me": naming a part creates a real variable, and ADR-044
// makes that the author's decision. This panel never edits the model.
//
// `report` is readabilityFindings(model), computed once by ModelTab so a
// selection re-render does not re-parse every formula.

const SHOW_LIMIT = 5;

export default function ReadabilitySection({ report, onSelect, onLocate }) {
  const { C: d } = useTheme();
  const [copiedId, setCopiedId] = useState(null);

  const findings = report?.findings || [];
  const coverage = report?.coverage || { total: 0, described: 0, undescribed: [] };
  const shape = findings.filter(f => f.fix === 'name-part');
  const thin = findings.filter(f => f.fix === 'inline');

  const mutedStyle = { fontSize: t.fontSize.xs, color: d.textMuted };
  const headingStyle = {
    fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.text,
    margin: `${t.space.sm} 0 ${t.space.xs}`,
  };
  const rowStyle = {
    display: 'flex', flexDirection: 'column', gap: '2px',
    padding: '4px 0', borderTop: `1px solid ${d.border}`,
  };
  const nameStyle = {
    alignSelf: 'flex-start', background: 'none', border: 'none', padding: 0,
    cursor: onSelect ? 'pointer' : 'default', font: 'inherit',
    fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.accent,
    textDecoration: onSelect ? 'underline' : 'none', textDecorationColor: d.accent + '55',
    textAlign: 'left',
  };
  const quoteStyle = {
    flex: 1, minWidth: 0, fontSize: t.fontSize.xs, color: d.text,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', wordBreak: 'break-word',
  };
  const copyStyle = {
    flexShrink: 0, padding: '2px 8px', minHeight: '24px', cursor: 'pointer',
    fontSize: t.fontSize.xs, borderRadius: t.radius.sm,
    border: `1px solid ${d.border}`, background: 'none', color: d.textMuted,
  };

  function select(variableId, kind) {
    onSelect?.(variableId, kind);
  }

  async function copyBlock(finding) {
    if (!navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(finding.detail.blockText);
      setCopiedId(finding.id);
    } catch (_) {
      // Clipboard refused (permissions, an insecure context) — leave the label
      // as Copy rather than claiming a copy that did not happen.
    }
  }

  // Nothing calculated at all: the same shape of empty state Coverage uses.
  if (coverage.total === 0 && findings.length === 0) {
    return (
      <div style={{ fontSize: t.fontSize.sm, color: d.textMuted, padding: `${t.space.xs} 0` }}>
        Nothing calculated yet — add a stock, flow or auxiliary first.
      </div>
    );
  }

  const coverageComplete = coverage.described === coverage.total;
  if (findings.length === 0 && coverageComplete) {
    return (
      <div style={{ fontSize: t.fontSize.xs, color: d.success, fontWeight: t.fontWeight.semibold }}>
        ✓ No formula nests deeper than the budget, and every variable has a description.
      </div>
    );
  }

  return (
    <div>
      {shape.length > 0 && (
        <>
          <div style={headingStyle}>
            {`${shape.length} formula${shape.length === 1 ? '' : 's'} deep enough to be hard to follow`}
          </div>
          {shape.slice(0, SHOW_LIMIT).map(f => (
            <div key={f.id} style={rowStyle} data-testid="readability-shape-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button type="button" style={nameStyle} onClick={() => select(f.scope.variableId, f.scope.kind)}>
                  {f.scope.variableName}
                </button>
                {onLocate && <button type="button" onClick={() => onLocate(f.scope.variableId, f.scope.kind)}
                  aria-label={`Locate ${f.scope.variableName} on canvas`} title="Locate on canvas"
                  style={{ background: 'none', border: 'none', padding: 0, margin: 0, display: 'flex', color: d.textMuted, cursor: 'pointer' }}>
                  <IconTarget size={12} />
                </button>}
              </div>
              <div style={mutedStyle}>{`nests ${f.detail.depth} levels deep`}</div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: t.space.xs }}>
                <span style={quoteStyle}>{`“${f.detail.blockText}”`}</span>
                <button
                  type="button"
                  style={copyStyle}
                  onClick={() => copyBlock(f)}
                  title="Copy this part, to paste into a new variable"
                  aria-label={`Copy the block from ${f.scope.variableName}`}
                >{copiedId === f.id ? 'Copied' : 'Copy'}</button>
              </div>
            </div>
          ))}
          {shape.length > SHOW_LIMIT && (
            <div style={mutedStyle}>{`and ${shape.length - SHOW_LIMIT} more — the full list is under Health.`}</div>
          )}
        </>
      )}

      {thin.length > 0 && (
        <>
          <div style={headingStyle}>
            {`${thin.length} variable${thin.length === 1 ? '' : 's'} that only restate${thin.length === 1 ? 's' : ''} another expression`}
          </div>
          {thin.slice(0, SHOW_LIMIT).map(f => (
            <div key={f.id} style={rowStyle} data-testid="readability-thin-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button type="button" style={nameStyle} onClick={() => select(f.scope.variableId, f.scope.kind)}>
                  {f.scope.variableName}
                </button>
                {onLocate && <button type="button" onClick={() => onLocate(f.scope.variableId, f.scope.kind)}
                  aria-label={`Locate ${f.scope.variableName} on canvas`} title="Locate on canvas"
                  style={{ background: 'none', border: 'none', padding: 0, margin: 0, display: 'flex', color: d.textMuted, cursor: 'pointer' }}>
                  <IconTarget size={12} />
                </button>}
              </div>
              <div style={mutedStyle}>{f.detail.sentence}</div>
            </div>
          ))}
          {thin.length > SHOW_LIMIT && (
            <div style={mutedStyle}>{`and ${thin.length - SHOW_LIMIT} more — the full list is under Health.`}</div>
          )}
        </>
      )}

      {!coverageComplete && (
        <div style={{ ...mutedStyle, marginTop: t.space.sm }}>
          {`${coverage.described} of ${coverage.total} variables have a description.`}
        </div>
      )}
    </div>
  );
}
