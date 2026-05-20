import React, { useState } from 'react';
import t from './tokens.js';

export default function ValidationPanel({ errors = [], warnings = [], compact = false }) {
  const [expanded, setExpanded] = useState(false);

  const hasErrors = errors.length > 0;
  const hasWarnings = warnings.length > 0;

  const status = hasErrors ? 'error' : hasWarnings ? 'warning' : 'ok';
  const bg    = { error: '#FDEDEC', warning: '#FEF9E7', ok: '#EAFAF1' }[status];
  const border= { error: t.danger, warning: t.warning, ok: t.success }[status];
  const icon  = { error: '⛔', warning: '⚠', ok: '✓' }[status];
  const text  = {
    error: `${errors.length} error${errors.length !== 1 ? 's' : ''} — model cannot run`,
    warning: `${warnings.length} warning${warnings.length !== 1 ? 's' : ''} — review before running`,
    ok: 'Model valid',
  }[status];

  if (compact) {
    return React.createElement('span', {
      onClick: () => setExpanded(!expanded),
      style: {
        display: 'inline-flex', alignItems: 'center', gap: '4px',
        padding: '3px 8px', borderRadius: t.radius.full, cursor: 'pointer',
        background: bg, border: `1px solid ${border}`, fontSize: t.fontSize.xs,
        fontWeight: t.fontWeight.medium, color: border,
      },
    }, `${icon} ${status === 'ok' ? 'Valid' : status === 'error' ? 'Errors' : 'Warnings'}`);
  }

  return React.createElement('div', {
    style: { borderRadius: t.radius.md, border: `1px solid ${border}`, background: bg, marginBottom: t.space.md },
  },
    React.createElement('div', { style: { padding: '10px 14px', fontWeight: t.fontWeight.medium, fontSize: t.fontSize.sm, color: border } },
      `${icon} ${text}`,
    ),
    hasErrors && React.createElement('ul', { style: { margin: '0 0 10px', paddingLeft: '24px', fontSize: t.fontSize.sm, color: t.danger } },
      ...errors.map((e, i) => React.createElement('li', { key: i }, e)),
    ),
    !hasErrors && hasWarnings && React.createElement('ul', { style: { margin: '0 0 10px', paddingLeft: '24px', fontSize: t.fontSize.sm, color: '#7D6608' } },
      ...warnings.map((w, i) => React.createElement('li', { key: i }, w)),
    ),
  );
}
