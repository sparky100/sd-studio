import React, { useState } from 'react';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';

// `getItemLink`/`onGoTo` (both optional) let a caller make individual
// messages clickable — getItemLink(message) resolves a message to a
// variable id (or null, if it doesn't name one this caller can navigate
// to), and onGoTo(id) is called when a resolvable message is clicked. Kept
// decoupled from any particular resolver (e.g. errorVariableLink.js's
// findValidationMessageVariable) so this stays a plain, model-agnostic
// display component — RunControls.jsx's compact usage passes neither and
// is unaffected.
export default function ValidationPanel({ errors = [], warnings = [], compact = false, getItemLink, onGoTo }) {
  const { C: d } = useTheme();
  const [expanded, setExpanded] = useState(false);

  const hasErrors   = errors.length   > 0;
  const hasWarnings = warnings.length > 0;
  const status = hasErrors ? 'error' : hasWarnings ? 'warning' : 'ok';

  const bg     = { error: t.alpha(d.danger, 0.14), warning: t.alpha(d.warning, 0.14), ok: t.alpha(d.success, 0.14) }[status];
  const border = { error: d.danger,  warning: d.warning, ok: d.success  }[status];
  const icon   = { error: '⛔',      warning: '⚠',       ok: '✓'        }[status];
  const text   = {
    error:   `${errors.length} error${errors.length !== 1 ? 's' : ''} — model cannot run`,
    warning: `${warnings.length} warning${warnings.length !== 1 ? 's' : ''} — review before running`,
    ok: 'Model valid',
  }[status];

  if (compact) {
    return React.createElement('span', {
      onClick: () => setExpanded(!expanded),
      style: {
        display: 'inline-flex', alignItems: 'center', gap: '4px',
        padding: '2px 8px', borderRadius: t.radius.full, cursor: 'pointer',
        background: bg, border: `1px solid ${border}44`,
        fontSize: t.fontSize.xs, fontWeight: t.fontWeight.medium, color: border,
      },
    }, `${icon} ${status === 'ok' ? 'Valid' : status === 'error' ? 'Errors' : 'Warnings'}`);
  }

  const items = hasErrors ? errors : warnings;
  const itemColor = hasErrors ? d.danger : d.warning;

  return React.createElement('div', {
    style: { borderRadius: t.radius.md, border: `1px solid ${border}44`, background: bg, marginBottom: t.space.sm },
  },
    React.createElement('div', {
      onClick: () => setExpanded(!expanded),
      style: {
        padding: '8px 14px', fontWeight: t.fontWeight.medium, fontSize: t.fontSize.sm, color: border,
        display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', userSelect: 'none',
      },
    },
      React.createElement('span', { style: { display: 'inline-block', transition: 'transform 0.15s', transform: expanded ? 'rotate(90deg)' : 'rotate(0deg)' } }, '▸'),
      `${icon} ${text}`,
    ),
    expanded && React.createElement('ul', { style: { margin: '0 0 8px', paddingLeft: '24px', fontSize: t.fontSize.sm, color: itemColor } },
      ...items.map((item, i) => {
        const linkId = getItemLink ? getItemLink(item) : null;
        return React.createElement('li', { key: i },
          linkId && onGoTo
            ? React.createElement('button', {
                onClick: () => onGoTo(linkId),
                style: { background: 'none', border: 'none', padding: 0, color: itemColor, textDecoration: 'underline', cursor: 'pointer', font: 'inherit', textAlign: 'left' },
              }, item)
            : item,
        );
      }),
    ),
  );
}
