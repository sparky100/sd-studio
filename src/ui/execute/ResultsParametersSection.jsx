import { listOverridableVariables } from '../../engine/applyOverrides.js';
import { groupBySubModel, isBooleanConstant } from './resultsSeries.js';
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
  if (isBooleanConstant(p, model)) return p.value ? 'ON' : 'OFF';
  const constant = (model.constants || []).find(c => c.id === (p.baseId || p.id));
  if (constant?.displayAsPercent) return `${formatDisplayNumber(p.value * 100)}%`;
  return formatDisplayNumber(Number(p.value));
}

// A card, not a full-width row — a row's name sits at the far left while
// flex-grow pushes it away from its own value at the far right, and on a
// wide panel that gap reads as two unrelated pieces of text (user report,
// screenshot: "the parameter name is visually separated by a lot of white
// space from the value"). A card keeps a parameter's name and value
// physically adjacent regardless of how wide the panel is — same fix,
// same reasoning, as ResultsMetricCards' own minmax cap just above this
// section.
function ParamCard({ p, model }) {
  const { C: d } = useTheme();
  return (
    <div style={{ background: d.bg, border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: '8px 10px', minWidth: 0 }}>
      <div title={p.name} style={{ display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '4px', overflow: 'hidden' }}>
        <span style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {p.name}
        </span>
        {p.description && (
          <span title={p.description} style={{ display: 'inline-flex', color: d.textMuted, flexShrink: 0 }}>
            <IconInfo size={11} />
          </span>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: t.space.xs }}>
        <span style={{ fontSize: '10px', color: d.textMuted, flexShrink: 0 }}>{kindLabel(p.kind)}</span>
        <span style={{ fontFamily: t.fontMono, fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text }}>
          {formatValue(p, model)}
        </span>
      </div>
    </div>
  );
}

// Same minmax-with-a-max-cap trick as ResultsMetricCards.jsx — auto-fit
// packs as many capped-width cards per row as fit, instead of stretching
// each one to fill leftover space.
function ParamGrid({ items, model }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 220px))', gap: t.space.sm }}>
      {items.map(p => <ParamCard key={p.id} p={p} model={model} />)}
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
    return <ParamGrid items={params} model={model} />;
  }
  return (
    <div>
      {groups.map(g => (
        <ResultsSubGroup key={g.subModel?.id ?? 'ungrouped'} subModel={g.subModel} count={g.items.length}>
          <ParamGrid items={g.items} model={model} />
        </ResultsSubGroup>
      ))}
    </div>
  );
}
