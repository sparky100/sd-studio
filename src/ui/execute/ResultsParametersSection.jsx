import { useMemo, useState } from 'react';
import { listOverridableVariables } from '../../engine/applyOverrides.js';
import { groupBySubModel, isBooleanConstant, subModelIdFor } from './resultsSeries.js';
import { differingParameterIds } from './parameterOverrides.js';
import { normaliseSearch } from './variableFilter.js';
import { formatDisplayNumber } from '../shared/charts/formatValue.js';
import { IconInfo } from '../shared/Icon.jsx';
import ResultsFilterBar from './ResultsFilterBar.jsx';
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
// physically adjacent regardless of how wide the panel is.
function ParamCard({ p, model, override, overrideTitle = null, hasSlider = false, onGoToSlider = null }) {
  const { C: d } = useTheme();
  const overrideText = typeof override === 'string' ? override : override?.label;
  const overrideDetail = overrideTitle ?? (typeof override === 'string' ? undefined : override?.title);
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
      {overrideText && (
        <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '4px', marginTop: '3px' }}>
          <span
            title={overrideDetail || overrideText}
            style={{ fontSize: '10px', color: d.accent, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          >{overrideText}</span>
          {hasSlider && onGoToSlider && (
            <button
              type="button"
              onClick={() => onGoToSlider(p.id)}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: '10px', color: d.accent, textDecoration: 'underline' }}
            >Go to slider</button>
          )}
        </div>
      )}
    </div>
  );
}

// Same minmax-with-a-max-cap trick as the old metric cards — auto-fit packs as
// many capped-width cards per row as fit, instead of stretching each one to
// fill leftover space.
function ParamGrid({ items, model, overrideLabels, sliderIds, onGoToSlider }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 220px))', gap: t.space.sm }}>
      {items.map(p => {
        const override = overrideLabels?.get(p.id) ?? null;
        return (
          <ParamCard
            key={p.id}
            p={p}
            model={model}
            override={override}
            hasSlider={!!sliderIds?.has(p.id)}
            onGoToSlider={override ? onGoToSlider : null}
          />
        );
      })}
    </div>
  );
}

// Read-only — NOT LiveParameterSliders.jsx adapted in place (that's
// editable, with debounce/override state a display doesn't need). Shows
// exactly what listOverridableVariables() already reports as this model's
// parameters — both constants AND stock initial conditions, the same set
// the Scenario builder and the JSON/Markdown export pack already treat as
// "the parameters" — grouped by sub-model.
//
// `model` is the model the RUN used (a snapshot when one exists), so the
// values are the ones that produced the results. `compareModel` is the live
// model, when the surface has one, so a saved run can say which values have
// changed since. `overrideLabels` marks values a slider or a case set;
// `sliderIds` says which of those have a slider to jump to.
export default function ResultsParametersSection({
  model, compareModel = null, overrideLabels = null, sliderIds = null, onGoToSlider = null,
}) {
  const { C: d } = useTheme();
  const [query, setQuery] = useState('');
  const [subModelId, setSubModelId] = useState('all');
  const params = useMemo(() => listOverridableVariables(model || {}), [model]);

  // The sub-models that actually hold a parameter, in the model's order, plus
  // "Not in a sub-model" only when something is unassigned.
  const subModelChoices = useMemo(() => {
    const subModels = model?.subModels || model?.sectors || [];
    if (subModels.length === 0) return [];
    const present = new Set();
    let hasUnassigned = false;
    for (const p of params) {
      const id = subModelIdFor(p.baseId || p.id, model);
      if (id && subModels.some(sm => sm.id === id)) present.add(id);
      else hasUnassigned = true;
    }
    return [
      ...subModels.filter(sm => present.has(sm.id)).map(sm => ({ id: sm.id, label: sm.name })),
      ...(hasUnassigned ? [{ id: 'none', label: 'Not in a sub-model' }] : []),
    ];
  }, [params, model]);

  const filtered = useMemo(() => {
    const q = normaliseSearch(query);
    return params.filter(p => {
      if (subModelId !== 'all') {
        const id = subModelIdFor(p.baseId || p.id, model);
        if (subModelId === 'none' ? id != null : id !== subModelId) return false;
      }
      return !q || normaliseSearch(p.name).includes(q);
    });
  }, [params, query, subModelId, model]);

  // A saved run's honest label is "differs from the current model"; the caller
  // may also know a slider/case set it. Both can be true, so merge, with the
  // specific slider/case label winning over the general one.
  const labels = useMemo(() => {
    const merged = new Map(overrideLabels || []);
    if (compareModel && model) {
      for (const id of differingParameterIds(model, compareModel)) {
        if (!merged.has(id)) {
          merged.set(id, {
            label: 'Differs from the current model',
            title: 'The value this run used is not the value the model has now — a slider, a case, or an edit since.',
          });
        }
      }
    }
    return merged.size > 0 ? merged : null;
  }, [overrideLabels, compareModel, model]);

  if (params.length === 0) {
    return <p style={{ fontSize: t.fontSize.sm, color: d.textMuted, margin: 0 }}>No parameters.</p>;
  }

  const groups = groupBySubModel(filtered, model, p => p.baseId);
  const showFilter = params.length > 6 || !!query || subModelId !== 'all';

  return (
    <div>
      {showFilter && (
        <ResultsFilterBar
          noun="parameters"
          query={query}
          onQuery={setQuery}
          subModelId={subModelId}
          onSubModel={setSubModelId}
          subModelChoices={subModelChoices}
          showKind={false}
          matches={filtered.length}
          total={params.length}
          onClear={() => { setQuery(''); setSubModelId('all'); }}
        />
      )}
      {filtered.length === 0 ? (
        <p style={{ fontSize: t.fontSize.sm, color: d.textMuted, margin: 0 }}>No parameters match this filter.</p>
      ) : groups ? (
        groups.map(g => (
          <ResultsSubGroup key={g.subModel?.id ?? 'ungrouped'} subModel={g.subModel} count={g.items.length}>
            <ParamGrid items={g.items} model={model} overrideLabels={labels} sliderIds={sliderIds} onGoToSlider={onGoToSlider} />
          </ResultsSubGroup>
        ))
      ) : (
        <ParamGrid items={filtered} model={model} overrideLabels={labels} sliderIds={sliderIds} onGoToSlider={onGoToSlider} />
      )}
    </div>
  );
}
