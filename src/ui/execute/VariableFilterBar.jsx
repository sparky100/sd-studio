import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { STATUS_FILTERS } from './variableFilter.js';

// The filter row above Run → Settings' Outputs and Slider parameters lists:
// a name search, a state filter (All / Shown / Hidden) and a count, so one
// variable can be found among hundreds and its state seen at a glance. It only
// narrows what the list shows — the list's own tick boxes are still the
// control, and the panel's header summary still counts the whole list.
export default function VariableFilterBar({
  noun = 'variables', query = '', onQuery, status = 'all', onStatus, matches = 0, total = 0, onClear,
}) {
  const { C: d } = useTheme();
  const active = !!query || status !== 'all';
  const control = {
    background: 'transparent', border: `1px solid ${d.border}`, borderRadius: 4,
    color: d.text, fontSize: '11px', padding: '5px 8px', fontFamily: 'inherit',
  };
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.xs, marginBottom: t.space.sm }}>
      <input
        type="search"
        value={query}
        onChange={e => onQuery(e.target.value)}
        placeholder={`Filter ${noun} by name…`}
        aria-label={`Filter ${noun} by name`}
        style={{ ...control, flex: '1 1 150px', minWidth: 120 }}
      />
      <select
        value={status}
        onChange={e => onStatus(e.target.value)}
        aria-label={`Filter ${noun} by whether they are shown`}
        style={{ ...control, flex: '0 0 auto' }}
      >
        {STATUS_FILTERS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
      </select>
      <span style={{ fontSize: '11px', color: d.textMuted, whiteSpace: 'nowrap' }} aria-live="polite">
        {matches} of {total}
      </span>
      {active && (
        <button
          type="button"
          onClick={onClear}
          style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: '10px', color: d.accent }}
        >
          Clear
        </button>
      )}
    </div>
  );
}
