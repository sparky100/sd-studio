import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { parseEquation, FUNCTION_CATALOG, FUNCTION_CATEGORY_LABELS, OPERATOR_CATALOG } from '../../engine/equations.js';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';

// Extract the partial identifier word at/just-before `pos` in `str`.
function getPrefix(str, pos) {
  if (!str || pos == null || pos <= 0) return '';
  const before = str.slice(0, pos);
  let i = before.length - 1;
  while (i >= 0 && /[a-zA-Z0-9_]/.test(before[i])) i--;
  return before.slice(i + 1);
}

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

// Categorized, searchable "Insert Function" picker — modeled on
// NodePalette.jsx's icon/label/hint pattern for a small typed catalog,
// since the flat InsertMenu list gives no way to browse 14 functions by
// purpose or compare similar ones (e.g. SMOOTH vs DELAY1 vs DELAY3). Only
// changes browsing/discovery; insertion still goes through the same
// onPick(fn) → insertAtCursor(`${fn.name}()`, -1) path as before.
function FunctionPickerMenu({ onPick }) {
  const { C: d } = useTheme();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState(null);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  function close() { setOpen(false); setSearch(''); setExpanded(null); }
  function pick(fn) { onPick(fn); close(); }

  const lc = search.trim().toLowerCase();
  const filtered = lc
    ? FUNCTION_CATALOG.filter(f =>
        f.name.toLowerCase().includes(lc) ||
        (f.plainName || '').toLowerCase().includes(lc) ||
        (FUNCTION_CATEGORY_LABELS[f.category] || '').toLowerCase().includes(lc)
      )
    : null;
  const groups = !filtered && Object.keys(FUNCTION_CATEGORY_LABELS)
    .map(cat => ({ cat, label: FUNCTION_CATEGORY_LABELS[cat], fns: FUNCTION_CATALOG.filter(f => f.category === cat) }))
    .filter(g => g.fns.length > 0);

  function renderRow(fn) {
    const isExpanded = expanded === fn.name;
    const detail = [fn.whenToUse, fn.vsRelated].filter(Boolean).join(' ');
    return React.createElement('div', { key: fn.name },
      React.createElement('div', {
        style: { display: 'flex', alignItems: 'center', gap: '4px', padding: '6px 8px', cursor: 'pointer', borderRadius: t.radius.sm },
        onClick: () => pick(fn),
        onMouseEnter: e => { e.currentTarget.style.background = d.surfaceHover; },
        onMouseLeave: e => { e.currentTarget.style.background = 'none'; },
      },
        React.createElement('div', { style: { flex: 1, minWidth: 0 } },
          React.createElement('div', { style: { fontSize: t.fontSize.sm, color: d.text, fontWeight: t.fontWeight.medium } }, fn.plainName || fn.name),
          React.createElement('div', { style: { fontSize: '10px', color: d.textMuted, fontFamily: t.fontMono, marginTop: '1px' } }, fn.signature),
        ),
        React.createElement('button', {
          type: 'button', title: isExpanded ? 'Hide details' : 'Show details',
          onClick: e => { e.stopPropagation(); setExpanded(isExpanded ? null : fn.name); },
          style: { flexShrink: 0, background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '11px', padding: '2px 4px' },
        }, isExpanded ? '▾' : '▸'),
      ),
      isExpanded && React.createElement('div', {
        style: { padding: '0 10px 8px 10px', fontSize: '11px', color: d.textMuted, lineHeight: 1.5 },
      },
        fn.description && React.createElement('div', null, fn.description),
        fn.example && React.createElement('div', { style: { marginTop: '4px', fontFamily: t.fontMono, color: d.text, fontSize: '11px' } }, fn.example),
        detail && React.createElement('div', { style: { marginTop: '4px' } }, detail),
      ),
    );
  }

  return React.createElement('div', { ref, style: { position: 'relative' } },
    React.createElement('button', {
      type: 'button', onClick: () => setOpen(o => !o),
      style: {
        padding: '4px 9px', minHeight: '28px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm,
        background: open ? d.surfaceHover : 'none', color: d.textMuted, fontSize: t.fontSize.xs,
        fontWeight: t.fontWeight.medium, cursor: 'pointer', whiteSpace: 'nowrap',
      },
    }, 'Insert Function ƒ(x) ▾'),
    open && React.createElement('div', {
      style: {
        position: 'absolute', top: '32px', left: 0, zIndex: t.zIndex.overlay, width: '300px',
        maxHeight: '340px', overflowY: 'auto', background: d.surfaceAlt, border: `1px solid ${d.border}`,
        borderRadius: t.radius.md, boxShadow: t.shadow.lg, padding: t.space.xs,
      },
    },
      React.createElement('input', {
        type: 'text', value: search, onChange: e => setSearch(e.target.value),
        placeholder: 'Search functions…', autoFocus: true,
        style: {
          width: '100%', boxSizing: 'border-box', padding: '5px 8px', marginBottom: t.space.xs,
          border: `1px solid ${d.border}`, borderRadius: t.radius.sm, fontSize: t.fontSize.sm,
          background: d.inputBg, color: d.text, outline: 'none',
        },
      }),
      filtered
        ? (filtered.length === 0
            ? React.createElement('div', { style: { padding: t.space.sm, fontSize: t.fontSize.xs, color: d.textMuted } }, `No functions match "${search}".`)
            : filtered.map(renderRow))
        : groups.map(g => React.createElement('div', { key: g.cat },
            React.createElement('div', {
              style: { padding: '4px 8px', fontSize: '10px', fontWeight: t.fontWeight.bold, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em' },
            }, g.label),
            ...g.fns.map(renderRow),
          )),
    ),
  );
}

export default function EquationEditor({ value, onChange, variableNames = new Set(), label, placeholder = 'Enter equation…', disabled = false }) {
  const { C: d } = useTheme();
  const [parseState, setParseState] = useState(null); // null | 'ok' | 'error'
  const [parseError, setParseError] = useState('');
  const [suggestState, setSuggestState] = useState(null); // null | { items, prefix, selectedIndex }
  const debounceRef = useRef(null);
  const inputRef = useRef(null);
  const cursorRef = useRef(null); // last known caret position, for insertion after a picker click steals focus
  const suggestRef = useRef(null); // suggestion dropdown, for click-outside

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

  useEffect(() => {
    if (!suggestState) return;
    function onDocClick(e) {
      if (suggestRef.current && !suggestRef.current.contains(e.target) && inputRef.current && !inputRef.current.contains(e.target)) {
        setSuggestState(null);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [suggestState]);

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
    const needsSpaceBefore = before && !/[\s(+\-*/^,<>=]$/.test(before);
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

  // Replaces the partial identifier at the cursor with `text` — used by
  // the autocomplete dropdown so that typing "Pop" and picking "Population"
  // yields "Population" rather than "PopPopulation".
  function insertSuggestion(text, cursorOffset = null) {
    const current = value || '';
    const pos = cursorRef.current ?? current.length;
    const prefix = getPrefix(current, pos);
    const wordStart = prefix ? pos - prefix.length : pos;
    const before = current.slice(0, wordStart);
    const after = current.slice(pos);
    const needsSpaceBefore = before && !/[\s(+\-*/^,<>=]$/.test(before);
    const insertion = (needsSpaceBefore ? ' ' : '') + text;
    const next = before + insertion + after;
    onChange(next);
    const newPos = wordStart + insertion.length + (cursorOffset ?? 0);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(newPos, newPos);
      cursorRef.current = newPos;
    });
    setSuggestState(null);
  }

  // ── Autocomplete computation ──────────────────────────────────────────────
  const sortedVariables = useMemo(() => Array.from(variableNames).sort((a, b) => a.localeCompare(b)), [variableNames]);

  function buildSuggestions(val, cursorPos) {
    const prefix = getPrefix(val, cursorPos);
    if (!prefix || prefix.length === 0) { return null; }
    const lc = prefix.toLowerCase();
    const varMatches = sortedVariables.filter(v => v.toLowerCase().startsWith(lc) && v !== prefix);
    const fnMatches = FUNCTION_CATALOG.filter(f => f.name.toLowerCase().startsWith(lc) && f.name !== prefix);
    if (varMatches.length === 0 && fnMatches.length === 0) return null;
    const items = [];
    if (varMatches.length > 0) {
      items.push({ type: 'header', label: 'Variables' });
      varMatches.forEach(v => items.push({ type: 'var', name: v }));
    }
    if (fnMatches.length > 0) {
      items.push({ type: 'header', label: 'Functions' });
      fnMatches.forEach(f => items.push({ type: 'fn', name: f.name, signature: f.signature }));
    }
    return { items, prefix, selectedIndex: 0 };
  }

  function handleChange(e) {
    const v = e.target.value;
    const cursorPos = e.target.selectionStart;
    cursorRef.current = cursorPos;
    setSuggestState(buildSuggestions(v, cursorPos));
    onChange(v);
  }

  function handleKeyUp(e) {
    cursorRef.current = e.target.selectionStart;
  }

  function handleSelect(e) {
    cursorRef.current = e.target.selectionStart;
  }

  function handleClick(e) {
    cursorRef.current = e.target.selectionStart;
    setSuggestState(buildSuggestions(value || '', e.target.selectionStart));
  }

  function handleKeyDown(e) {
    if (!suggestState) return;
    const { items, prefix, selectedIndex } = suggestState;
    const itemCount = items.filter(i => i.type !== 'header').length;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = (selectedIndex + 1) % itemCount;
      setSuggestState({ items, prefix, selectedIndex: next });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = (selectedIndex - 1 + itemCount) % itemCount;
      setSuggestState({ items, prefix, selectedIndex: prev });
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      let idx = -1;
      for (const item of items) {
        if (item.type !== 'header') idx++;
        if (idx === selectedIndex) {
          if (item.type === 'var') insertSuggestion(item.name);
          else if (item.type === 'fn') insertSuggestion(`${item.name}()`, -1);
          break;
        }
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setSuggestState(null);
    }
  }

  function handleFocus() {
    setSuggestState(buildSuggestions(value || '', cursorRef.current));
  }

  const inputEvents = disabled ? {} : {
    onChange: handleChange,
    onKeyUp: handleKeyUp,
    onSelect: handleSelect,
    onClick: handleClick,
    onKeyDown: handleKeyDown,
    onFocus: handleFocus,
  };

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
        ...inputEvents,
      }),
      parseState && React.createElement('span', {
        style: { position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', fontSize: '13px', color: parseState === 'ok' ? d.success : d.danger },
        'aria-hidden': 'true',
      }, parseState === 'ok' ? '✓' : '✗'),

      // ── Autocomplete dropdown ─────────────────────────────────────────
      suggestState && React.createElement('div', {
        ref: suggestRef,
        style: {
          position: 'absolute', top: '100%', left: 0, right: 0, zIndex: t.zIndex.overlay,
          maxHeight: '200px', overflowY: 'auto', background: d.surfaceAlt,
          border: `1px solid ${d.border}`, borderRadius: t.radius.md,
          boxShadow: t.shadow.lg, marginTop: '2px',
        },
      }, (() => {
        let idx = -1;
        return suggestState.items.map((item, i) => {
          if (item.type === 'header') {
            return React.createElement('div', { key: `h-${i}`, style: { padding: '4px 8px', fontSize: '10px', fontWeight: t.fontWeight.bold, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em' } }, item.label);
          }
          idx++;
          const selected = idx === suggestState.selectedIndex;
          if (item.type === 'var') {
            return React.createElement('div', {
              key: item.name, role: 'option', 'aria-selected': selected,
              onClick: () => insertSuggestion(item.name),
              onMouseEnter: () => setSuggestState({ ...suggestState, selectedIndex: idx }),
              style: {
                padding: '6px 10px', cursor: 'pointer', fontFamily: t.fontMono, fontSize: t.fontSize.sm,
                background: selected ? d.surfaceHover : 'transparent', color: d.text,
              },
            }, item.name);
          }
          if (item.type === 'fn') {
            return React.createElement('div', {
              key: item.name, role: 'option', 'aria-selected': selected,
              onClick: () => insertSuggestion(`${item.name}()`, -1),
              onMouseEnter: () => setSuggestState({ ...suggestState, selectedIndex: idx }),
              style: {
                padding: '6px 10px', cursor: 'pointer',
                background: selected ? d.surfaceHover : 'transparent',
              },
            },
              React.createElement('span', { style: { fontFamily: t.fontMono, fontSize: t.fontSize.sm, color: d.text } }, item.name),
              React.createElement('span', { style: { fontSize: '10px', color: d.textMuted, fontFamily: t.fontFamily, marginLeft: '6px' } }, item.signature),
            );
          }
          return null;
        });
      })()),
    ),
    !disabled && React.createElement('div', { style: { display: 'flex', gap: t.space.xs, marginTop: t.space.xs } },
      React.createElement(InsertMenu, {
        label: 'Insert Variable ▾',
        empty: 'No variables available yet.',
        items: sortedVariables.map(name => ({ key: name, title: name })),
        onPick: item => insertAtCursor(forEquation(item.title)),
      }),
      React.createElement(FunctionPickerMenu, {
        onPick: fn => insertAtCursor(`${fn.name}()`, -1),
      }),
      React.createElement(InsertMenu, {
        label: 'Insert Operator ▾',
        empty: 'No operators available.',
        items: OPERATOR_CATALOG.map(op => ({ key: op.symbol, title: op.label, subtitle: op.description })),
        onPick: item => {
          const op = OPERATOR_CATALOG.find(o => o.symbol === item.key);
          // Word-operators (AND/OR/NOT) need a trailing space so they don't
          // merge with whatever follows; symbol operators (<, >=, ...) don't.
          const text = /^[A-Z]+$/.test(op.symbol) ? `${op.symbol} ` : op.symbol;
          insertAtCursor(text);
        },
      }),
    ),
    parseState === 'error' && React.createElement('p', {
      role: 'alert', style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: d.danger },
    }, parseError),
  );
}
