import { listOverridableVariables } from '../../engine/applyOverrides.js';
import { groupBySubModel } from './resultsSeries.js';
import { formatDisplayNumber } from '../shared/charts/formatValue.js';
import { IconInfo } from '../shared/Icon.jsx';
import ResultsSubGroup from './ResultsSubGroup.jsx';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../shared/nodeLabels.js';

function kindLabel(kind) {
  return kind === 'stock-initial' ? `${NODE_LABELS.stock.singular} (initial)` : NODE_LABELS.constant.singular;
}

// Boolean-ness/percent-ness live on the underlying constant, not on
// listOverridableVariables' own row — same p.baseId lookup
// LiveParameterSliders.jsx already does for its identical reason (see its
// matching comment there).
function formatValue(p, model) {
  const constant = (model.constants || []).find(c => c.id === (p.baseId || p.id));
  if (constant?.isBoolean) return p.value ? 'ON' : 'OFF';
  if (constant?.displayAsPercent) return `${formatDisplayNumber(p.value * 100)}%`;
  return formatDisplayNumber(Number(p.value));
}

function ParamRow({ p, model }) {
  const { C: d } = useTheme();
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.sm, padding: '4px 0', fontSize: t.fontSize.sm }}>
      <span style={{ flex: '1 1 160px', minWidth: 0, color: d.text, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
        {p.name}
        {p.description && (
          <span title={p.description} style={{ display: 'inline-flex', color: d.textMuted }}>
            <IconInfo size={11} />
          </span>
        )}
      </span>
      <span style={{ fontSize: t.fontSize.xs, color: d.textMuted, flexShrink: 0 }}>{kindLabel(p.kind)}</span>
      <span style={{ fontFamily: t.fontMono, fontSize: t.fontSize.xs, color: d.text, minWidth: '60px', textAlign: 'right', flexShrink: 0 }}>
        {formatValue(p, model)}
      </span>
    </div>
  );
}

// Read-only — NOT LiveParameterSliders.jsx adapted in place (that's
// editable, with debounce/override state a display doesn't need). Shows
// exactly what listOverridableVariables() already reports as this model's
// parameters — both constants AND stock initial conditions, the same set
// the Scenario builder and the JSON/Markdown export pack already treat as
// "the parameters" — grouped by sub-model when the model actually uses
// them (groupBySubModel returns null otherwise, so this renders one flat
// list, same as before sub-model grouping existed).
export default function ResultsParametersSection({ model }) {
  const { C: d } = useTheme();
  const params = listOverridableVariables(model || {});
  if (params.length === 0) {
    return <p style={{ fontSize: t.fontSize.sm, color: d.textMuted, margin: 0 }}>No parameters.</p>;
  }

  const groups = groupBySubModel(params, model, p => p.baseId);

  if (!groups) {
    return <div>{params.map(p => <ParamRow key={p.id} p={p} model={model} />)}</div>;
  }
  return (
    <div>
      {groups.map(g => (
        <ResultsSubGroup key={g.subModel?.id ?? 'ungrouped'} subModel={g.subModel} count={g.items.length}>
          {g.items.map(p => <ParamRow key={p.id} p={p} model={model} />)}
        </ResultsSubGroup>
      ))}
    </div>
  );
}
