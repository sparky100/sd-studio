import { useMemo } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import CollapsibleSection from './CollapsibleSection.jsx';
import { findLayoutHubs } from '../layoutHubs.js';

// Manual layout-hub suggestions in the Model tab. Ranked by structural
// connections only (no position dependency, and no displayed score): each
// row offers actions the modeller chooses to take - explore its connections,
// add a ghost if it is a ghostable kind read across sub-models, or hide it
// from the canvas. Nothing happens automatically, and an edge-less model
// hides the section entirely.
const HUB_LIMIT = 5;

export default function LayoutHubsSection({
  model, onExplore, onAddGhost, onToggleHidden, hiddenIds,
}) {
  const { C: d } = useTheme();
  const hubs = useMemo(() => findLayoutHubs(model, { limit: HUB_LIMIT }), [
    model.stocks, model.flows, model.auxiliaries, model.constants, model.tableFunctions,
    model.causalLinks, model.subModels,
  ]);
  if (hubs.length === 0) return null;

  const subModelName = id => {
    if (!id) return null;
    return (model.subModels || []).find(sm => sm.id === id)?.name || id;
  };
  const actionStyle = {
    padding: '4px 8px', minHeight: 28, borderRadius: t.radius.sm, cursor: 'pointer',
    border: `1px solid ${d.border}`, background: 'none', color: d.accent,
    fontSize: t.fontSize.xs, fontWeight: t.fontWeight.medium, whiteSpace: 'nowrap',
  };
  const mutedStyle = { fontSize: t.fontSize.xs, color: d.textMuted };

  return (
    <CollapsibleSection title="Layout hubs" defaultOpen={false} badge={{ text: String(hubs.length), tone: 'muted' }}>
      <div style={{ ...mutedStyle, marginBottom: t.space.sm }}>
        Variables with the most direct connections. These are suggestions - nothing changes until you choose an action.
      </div>
      {hubs.map(hub => {
        const hidden = !!hiddenIds?.has(hub.id);
        const subModel = subModelName(hub.subModelId);
        return (
          <div
            key={hub.id}
            data-testid={`layout-hub-${hub.id}`}
            style={{ padding: `${t.space.sm} 0`, borderTop: `1px solid ${d.border}`, display: 'flex', flexDirection: 'column', gap: '4px' }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: t.space.xs }}>
              <strong style={{ fontSize: t.fontSize.sm, color: d.text }}>{hub.name}</strong>
              <span style={mutedStyle}>{subModel || 'No sub-model'}</span>
            </div>
            <div style={mutedStyle}>
              {`${hub.neighbourCount} ${hub.neighbourCount === 1 ? 'connection' : 'connections'}`}
              {hub.crossSubModelCount > 0 ? ` - ${hub.crossSubModelCount} across sub-models` : ''}
            </div>
            {hub.canGhost && (
              <div style={mutedStyle}>
                {`Read from ${hub.crossSubModelReaderCount} other sub-model ${hub.crossSubModelReaderCount === 1 ? 'reader' : 'readers'}. A ghost can shorten those links.`}
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: t.space.xs }}>
              {onExplore && (
                <button
                  type="button"
                  aria-label={`Explore connections for ${hub.name}`}
                  title={`Explore connections for ${hub.name}`}
                  onClick={() => onExplore(hub.id, hub.kind)}
                  style={actionStyle}
                >Explore</button>
              )}
              {hub.canGhost && onAddGhost && (
                <button
                  type="button"
                  aria-label={`Add ghost for ${hub.name}`}
                  title={`Add a ghost placement of ${hub.name} near its cross-sub-model readers`}
                  onClick={() => onAddGhost(hub.id, hub.kind)}
                  style={actionStyle}
                >Add ghost</button>
              )}
              {onToggleHidden && (
                <button
                  type="button"
                  aria-label={hidden ? `Show ${hub.name} on canvas` : `Hide ${hub.name} from canvas`}
                  title={hidden ? `Show ${hub.name} on canvas` : `Hide ${hub.name} from canvas`}
                  aria-pressed={hidden}
                  onClick={() => onToggleHidden(hub.id)}
                  style={actionStyle}
                >{hidden ? 'Show on canvas' : 'Hide from canvas'}</button>
              )}
            </div>
          </div>
        );
      })}
    </CollapsibleSection>
  );
}
