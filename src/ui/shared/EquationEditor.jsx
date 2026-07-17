import React, { useState, useEffect, useRef, useCallback } from 'react';
import { parseEquation } from '../../engine/equations.js';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';

export default function EquationEditor({ value, onChange, variableNames = new Set(), label, placeholder = 'Enter equation…', disabled = false }) {
  const { C: d } = useTheme();
  const [parseState, setParseState] = useState(null); // null | 'ok' | 'error'
  const [parseError, setParseError] = useState('');
  const debounceRef = useRef(null);

  const validate = useCallback((v) => {
    if (!v || v.trim() === '') { setParseState(null); setParseError(''); return; }
    const result = parseEquation(v, variableNames);
    if (result.ok) { setParseState('ok'); setParseError(''); }
    else { setParseState('error'); setParseError(result.error); }
  }, [variableNames]);

  useEffect(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => validate(value), 300);
    return () => clearTimeout(debounceRef.current);
  }, [value, validate]);

  const borderColor =
    parseState === 'ok'    ? d.success :
    parseState === 'error' ? d.danger  : d.inputBorder;

  return React.createElement('div', { style: { marginBottom: t.space.sm } },
    label && React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, label),
    React.createElement('div', { style: { position: 'relative' } },
      React.createElement('input', {
        type: 'text', value: value || '', disabled,
        onChange: e => onChange(e.target.value),
        placeholder,
        style: {
          width: '100%', boxSizing: 'border-box',
          padding: '7px 32px 7px 10px',
          border: `1px solid ${borderColor}`,
          borderRadius: t.radius.md,
          fontSize: t.fontSize.base,
          fontFamily: t.fontMono,
          background: disabled ? d.surfaceAlt : d.inputBg,
          color: d.text,
          outline: 'none',
        },
      }),
      parseState && React.createElement('span', {
        style: { position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', fontSize: '13px', color: parseState === 'ok' ? d.success : d.danger },
        'aria-hidden': 'true',
      }, parseState === 'ok' ? '✓' : '✗'),
    ),
    parseState === 'error' && React.createElement('p', {
      role: 'alert', style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: d.danger },
    }, parseError),
  );
}
