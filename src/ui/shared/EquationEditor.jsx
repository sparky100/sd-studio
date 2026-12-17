import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { parseEquation, FUNCTION_CATALOG, FUNCTION_CATEGORY_LABELS, OPERATOR_CATALOG, BARE_IDENT_RE } from '../../engine/equations.js';
import t from './tokens.js';
import { Caption } from './Heading.jsx';
import { useTheme } from './ThemeContext.jsx';
import { classifyFormulaSpans, formulaSpanColor } from './formulaHighlight.js';
import { PatternMenu, PatternSlotForm } from './EquationPatternPicker.jsx';
import { getVariableTypes } from '../editors/variableNames.js';
import { IconCheck, IconCircleX } from './Icon.jsx';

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
          background: d.inputBg, color: d.text,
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

export default function EquationEditor({ value, onChange, variableNames = new Set(), label, placeholder = 'Enter equation…', autoFocus = false, disabled = false, model, ownerId, ownerKind, focusReference, onFocusReferenceHandled }) {
  const { C: d } = useTheme();
  const [parseState, setParseState] = useState(null); // null | 'ok' | 'error'
  const [parseError, setParseError] = useState('');
  const [suggestState, setSuggestState] = useState(null); // null | { items, prefix, selectedIndex }
  const [selectedPattern, setSelectedPattern] = useState(null);
  const debounceRef = useRef(null);
  const inputRef = useRef(null);
  const cursorRef = useRef(null); // last known caret position, for insertion after a picker click steals focus
  const suggestRef = useRef(null); // suggestion dropdown, for click-outside
  const highlightRef = useRef(null); // syntax-highlight overlay, kept scroll-synced with the input

  useEffect(() => {
    if (!focusReference?.spans?.length || !inputRef.current) return;
    const el = inputRef.current;
    const { start, end } = focusReference.spans[0];
    el.focus();
    el.setSelectionRange(start, end);
    el.scrollIntoView({ block: 'center' });
    onFocusReferenceHandled?.();
  }, [focusReference]);

  // Place the caret at the end on mount when the editor is opened from a cell
  // (the table's inline editor passes autoFocus so Excel's F2 "caret at end"
  // behaviour holds; Define never sets it).
  useEffect(() => {
    if (!autoFocus) return;
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    const len = (value || '').length;
    el.setSelectionRange(len, len);
    requestAnimationFrame(() => syncHighlightScroll(el));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocus]);

  // Keeps the token-colored overlay horizontally in step with the input's own
  // scrolling (a formula being typed longer than the current column width is
  // the one place the two can drift apart).
  function syncHighlightScroll(el) {
    if (highlightRef.current && el) highlightRef.current.scrollLeft = el.scrollLeft;
  }
  function handleScroll(e) {
    syncHighlightScroll(e.target);
  }

  // Auto-grows the editor vertically: a formula longer than the current column
  // width wraps onto extra lines (the highlight overlay wraps identically)
  // instead of scrolling horizontally out of view.
  function fitHeight(el) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, 34)}px`;
    syncHighlightScroll(el);
  }
  useEffect(() => {
    fitHeight(inputRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // The height must also follow the editor's width. Measured only when the
  // value changes, a formula first laid out while its panel was hidden or
  // wider (an inspector still opening, a collapsed section) kept a one-line
  // box while the overlay wrapped onto a second line underneath the buttons.
  // Refit whenever the width changes, and once the mono font has loaded.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return undefined;
    let lastWidth = el.clientWidth;
    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        const w = el.clientWidth;
        if (w === lastWidth) return; // our own height change, not a resize
        lastWidth = w;
        fitHeight(el);
      });
      ro.observe(el);
    }
    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => { if (!cancelled) fitHeight(el); });
    }
    return () => { cancelled = true; if (ro) ro.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const validate = useCallback((v) => {
    if (!v || v.trim() === '') { setParseState(null); setParseError(''); return; }
    // A leading "=" is Formula Mode (the table's staged editor prefixes the
    // cell text with it) — it's presentation, not part of the equation, so
    // strip it before parsing. Equations can't legitimately start with "=".
    const result = parseEquation(v.replace(/^=/, ''), variableNames);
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

  // R10: the dropdown was always anchored top:100% (below the input) with
  // no viewport awareness — fine near the top of a scrollable panel, but
  // an equation field low in the Inspector (or, on a phone, one sitting
  // right above the on-screen keyboard) could render it partly hidden with
  // nothing to scroll it into view. Standard popover "flip" behavior: only
  // above when there's genuinely more room there than below, so this never
  // flips a field that's simply near the top of its container. 220px is a
  // rough stand-in for the real dropdown height (maxHeight caps it there;
  // measuring the actual rendered height would need a second layout pass
  // after suggestRef mounts, not worth it for a threshold this coarse).
  const [suggestAbove, setSuggestAbove] = useState(false);
  useEffect(() => {
    if (!suggestState || !inputRef.current) { setSuggestAbove(false); return; }
    const rect = inputRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    setSuggestAbove(spaceBelow < 220 && spaceAbove > spaceBelow);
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
    requestAnimationFrame(() => syncHighlightScroll(e.target));
  }

  function handleKeyUp(e) {
    cursorRef.current = e.target.selectionStart;
    syncHighlightScroll(e.target);
  }

  function handleSelect(e) {
    cursorRef.current = e.target.selectionStart;
    syncHighlightScroll(e.target);
  }

  function handleClick(e) {
    cursorRef.current = e.target.selectionStart;
    setSuggestState(buildSuggestions(value || '', e.target.selectionStart));
    syncHighlightScroll(e.target);
  }

  function handleKeyDown(e) {
    if (!suggestState) {
      // No dropdown: swallow Enter so the editor never inserts newlines (an
      // equation is an expression, not multi-line). An enclosing staged cell
      // commits on Enter via its own document-level listener — preventDefault
      // doesn't stop that, it only cancels the textarea's default newline.
      if (e.key === 'Enter') e.preventDefault();
      return;
    }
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
      // A suggestion is being accepted — swallow the key entirely so an
      // enclosing inline editor (the table's formula cell) doesn't also treat
      // it as "commit the cell" / "move to the next cell".
      e.preventDefault();
      e.stopPropagation();
      let idx = -1;
      for (const item of items) {
        if (item.type !== 'header') idx++;
        if (idx === selectedIndex) {
          if (item.type === 'var') insertSuggestion(forEquation(item.name));
          else if (item.type === 'fn') insertSuggestion(`${item.name}()`, -1);
        }
      }
    } else if (e.key === 'Escape') {
      // First Escape closes just the dropdown, not the whole editor — again
      // stopped so an enclosing inline editor keeps its own Escape-to-revert.
      e.preventDefault();
      e.stopPropagation();
      setSuggestState(null);
    }
  }

  function handleFocus() {
    setSuggestState(buildSuggestions(value || '', cursorRef.current));
    syncHighlightScroll(inputRef.current);
  }

  const inputEvents = disabled ? {} : {
    onChange: handleChange,
    onKeyUp: handleKeyUp,
    onSelect: handleSelect,
    onClick: handleClick,
    onKeyDown: handleKeyDown,
    onFocus: handleFocus,
    onScroll: handleScroll,
  };

  const forEquation = name => BARE_IDENT_RE.test(name) ? name : `"${name}"`;

  // name → object type ('stock'|'flow'|'auxiliary'|'constant'|'table'|'time'),
  // so a referenced name highlights in the same color as its node on the
  // canvas. `model` is optional (a couple of callers don't have one handy);
  // those fall back to the generic single-color highlighting they always had.
  const variableTypes = useMemo(() => (model ? getVariableTypes(model) : null), [model]);

  // Classified, theme-colored spans rendered under the (now transparent-text)
  // input. The input keeps its own text purely for caret/metrics fidelity;
  // the overlay supplies the visible color.
  const hlSpans = disabled ? null : classifyFormulaSpans(value || '', variableNames, variableTypes);

  return React.createElement('div', { style: { marginBottom: t.space.sm } },
    label && React.createElement(Caption, { as: 'label' }, label),
    React.createElement('div', { style: { position: 'relative' } },
      React.createElement('div', {
        ref: highlightRef,
        'aria-hidden': 'true',
        style: {
          position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
          overflow: 'hidden', pointerEvents: 'none',
          padding: '7px 32px 7px 10px',
          border: '1px solid transparent',
          borderRadius: t.radius.md,
          background: d.inputBg,
          fontFamily: t.fontMono, fontSize: t.fontSize.base,
          lineHeight: '1.4',
          whiteSpace: 'pre-wrap',
          overflowWrap: 'break-word',
          color: d.text,
          boxSizing: 'border-box',
        },
      }, hlSpans && hlSpans.map((s, i) => React.createElement('span', { key: i, style: { color: formulaSpanColor(d, s.type) } }, s.text))),
      React.createElement('textarea', {
        ref: inputRef,
        rows: 1, value: value || '', disabled,
        autoFocus,
        placeholder,
        spellCheck: 'false',
        style: {
          width: '100%', boxSizing: 'border-box',
          padding: '7px 32px 7px 10px',
          border: `1px solid ${borderColor}`,
          borderRadius: t.radius.md,
          fontSize: t.fontSize.base,
          fontFamily: t.fontMono,
          lineHeight: '1.4',
          background: disabled ? d.surfaceAlt : 'transparent',
          color: disabled ? d.text : 'transparent',
          caretColor: d.text,
          position: 'relative',
          resize: 'none',
          overflow: 'hidden',
                  },
        ...inputEvents,
      }),
      parseState && React.createElement('span', {
        style: { position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', display: 'flex', color: parseState === 'ok' ? d.success : d.danger },
        'aria-hidden': 'true',
      }, parseState === 'ok' ? React.createElement(IconCheck, { size: 13 }) : React.createElement(IconCircleX, { size: 13 })),

      // ── Autocomplete dropdown ─────────────────────────────────────────
      suggestState && React.createElement('div', {
        ref: suggestRef,
        style: {
          position: 'absolute', left: 0, right: 0, zIndex: t.zIndex.overlay,
          ...(suggestAbove ? { bottom: '100%', marginBottom: '2px' } : { top: '100%', marginTop: '2px' }),
          maxHeight: '200px', overflowY: 'auto', background: d.surfaceAlt,
          border: `1px solid ${d.border}`, borderRadius: t.radius.md,
          boxShadow: t.shadow.lg,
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
              onClick: () => insertSuggestion(forEquation(item.name)),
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
    !disabled && React.createElement('div', { style: { display: 'flex', gap: t.space.xs, marginTop: t.space.xs, flexWrap: 'wrap' } },
      React.createElement(PatternMenu, {
        model, ownerId, ownerKind,
        label: 'Insert Pattern ▾',
        disabled,
        onPick: pattern => setSelectedPattern(pattern),
      }),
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
    selectedPattern && React.createElement(PatternSlotForm, {
      key: selectedPattern.id,
      pattern: selectedPattern,
      model, ownerId, ownerKind,
      placement: 'inline',
      existingEquation: value || '',
      onConfirm: eq => { setSelectedPattern(null); onChange(eq); },
      onCancel: () => setSelectedPattern(null),
    }),
    parseState === 'error' && React.createElement('p', {
      role: 'alert', style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: d.danger },
    }, parseError),
  );
}
