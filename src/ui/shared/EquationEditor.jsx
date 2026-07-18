import React, { useState, useEffect, useRef, useCallback } from 'react';
import { parseEquation, FUNCTION_CATALOG } from '../../engine/equations.js';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';

// Popover listing insertable items (variables or functions) — click an item
// to splice it into the equation at the input's current cursor position.
function InsertMenu({ label, items, onPick, empty }) {
  const { C: d } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  return React.createElement('div', { ref, style: { position: 'relative' } },
    React.createElement('button', {
      type: 'button', onClick: () => setOpen(o => !o),
      style: {
        padding: '4px 9px', minHeight: '28px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm,
        background: open ? d.surfaceHover : 'none', color: d.textMuted, fontSize: t.fontSize.xs,
        fontWeight: t.fontWeight.medium, cursor: 'pointer', whiteSpace: 'nowrap',
      },
    }, label),
    open && React.createElement('div', {
      style: {
        position: 'absolute', top: '32px', left: 0, zIndex: t.zIndex.overlay, minWidth: '200px', maxWidth: '280px',
        maxHeight: '240px', overflowY: 'auto', background: d.surfaceAlt, border: `1px solid ${d.border}`,
        borderRadius: t.radius.md, boxShadow: t.shadow.lg, padding: t.space.xs,
      },
    },
      items.length === 0
        ? React.createElement('div', { style: { padding: t.space.sm, fontSize: t.fontSize.xs, color: d.textMuted } }, empty)
        : items.map(item => React.createElement('button', {
          key: item.key, type: 'button',
          onClick: () => { onPick(item); setOpen(false); },
          style: {
            display: 'block', width: '100%', textAlign: 'left', padding: '6px 8px', border: 'none', borderRadius: t.radius.sm,
            background: 'none', cursor: 'pointer', fontFamily: t.fontMono,
          },
          onMouseEnter: e => { e.currentTarget.style.background = d.surfaceHover; },
          onMouseLeave: e => { e.currentTarget.style.background = 'none'; },
        },
          React.createElement('div', { style: { fontSize: t.fontSize.sm, color: d.text, fontWeight: t.fontWeight.medium } }, item.title),
          item.subtitle && React.createElement('div', { style: { fontSize: '10px', color: d.textMuted, fontFamily: t.fontFamily, marginTop: '1px' } }, item.subtitle),
        )),
    ),
  );
}

export default function EquationEditor({ value, onChange, variableNames = new Set(), label, placeholder = 'Enter equation…', disabled = false }) {
  const { C: d } = useTheme();
  const [parseState, setParseState] = useState(null); // null | 'ok' | 'error'
  const [parseError, setParseError] = useState('');
  const debounceRef = useRef(null);
  const inputRef = useRef(null);
  const cursorRef = useRef(null); // last known caret position, for insertion after a picker click steals focus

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

  // Splices `text` into the equation at the last-known caret position (or
  // the end, if the input never had focus), then restores focus with the
  // caret placed right after the inserted text — `cursorOffset` lets a
  // function insert (e.g. "MAX()") land the caret *inside* the parens.
  function insertAtCursor(text, cursorOffset = null) {
    const current = value || '';
    const pos = cursorRef.current ?? current.length;
    const before = current.slice(0, pos);
    const after = current.slice(pos);
    const needsSpaceBefore = before && !/[\s(+\-*/^,]$/.test(before);
    const insertion = (needsSpaceBefore ? ' ' : '') + text;
    const next = before + insertion + after;
    onChange(next);
    const newPos = pos + insertion.length + (cursorOffset ?? 0);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(newPos, newPos);
      cursorRef.current = newPos;
    });
  }

  const sortedVariables = Array.from(variableNames).sort((a, b) => a.localeCompare(b));

  // Only a plain [A-Za-z_][A-Za-z0-9_]* token tokenises as a bare
  // identifier — anything else (spaces, punctuation, a leading digit) needs
  // the quoted-name syntax ("Growth Rate") to round-trip through the parser.
  const BARE_IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
  const forEquation = name => BARE_IDENT_RE.test(name) ? name : `"${name}"`;

  return React.createElement('div', { style: { marginBottom: t.space.sm } },
    label && React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, label),
    React.createElement('div', { style: { position: 'relative' } },
      React.createElement('input', {
        ref: inputRef,
        type: 'text', value: value || '', disabled,
        onChange: e => onChange(e.target.value),
        onSelect: e => { cursorRef.current = e.target.selectionStart; },
        onKeyUp: e => { cursorRef.current = e.target.selectionStart; },
        onClick: e => { cursorRef.current = e.target.selectionStart; },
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
    !disabled && React.createElement('div', { style: { display: 'flex', gap: t.space.xs, marginTop: t.space.xs } },
      React.createElement(InsertMenu, {
        label: 'Insert Variable ▾',
        empty: 'No variables available yet.',
        items: sortedVariables.map(name => ({ key: name, title: name })),
        onPick: item => insertAtCursor(forEquation(item.title)),
      }),
      React.createElement(InsertMenu, {
        label: 'Insert Function ƒ(x) ▾',
        empty: 'No functions available.',
        items: FUNCTION_CATALOG.map(fn => ({ key: fn.name, title: fn.signature, subtitle: fn.description })),
        onPick: item => {
          const fn = FUNCTION_CATALOG.find(f => f.signature === item.title);
          insertAtCursor(`${fn.name}()`, -1);
        },
      }),
    ),
    parseState === 'error' && React.createElement('p', {
      role: 'alert', style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: d.danger },
    }, parseError),
  );
}
